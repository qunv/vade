package vocab

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func TestContextualSenseRankingAndManualLock(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := NewRepository(db)
	ctx := context.Background()
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	capturedAt := time.Now().UTC().Add(-time.Minute)
	contextSentence := "The army launched a military assault and attacked the city overnight."
	capture := model.Capture{
		ClientCaptureID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", ItemType: model.ItemTypeWord,
		DisplayText: "attack", NormalizedText: "attack", SourceType: model.SourceTypeWeb, ContextSentence: &contextSentence,
		AnchorData: []byte("{}"), Metadata: []byte("{}"), CapturedAt: capturedAt,
	}
	result, err := repository.SaveCapture(ctx, userID, capture)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.user_vocabularies WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.srs_profiles WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, result.VocabularyItemID).Error
	}()
	var military, illness struct{ ID uuid.UUID }
	if err := db.Raw(`INSERT INTO vocab.vocabulary_meanings(vocabulary_item_id,meaning_language_code,meaning_text,position,metadata) VALUES (?,'vi','cuộc tấn công',1,'{"definition_en":"an aggressive military assault against an enemy","example_en":"The army began its attack at dawn."}'::jsonb) RETURNING id`, result.VocabularyItemID).Scan(&military).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Raw(`INSERT INTO vocab.vocabulary_meanings(vocabulary_item_id,meaning_language_code,meaning_text,position,metadata) VALUES (?,'vi','cơn đau',2,'{"definition_en":"a sudden episode of illness or pain","example_en":"He suffered a heart attack."}'::jsonb) RETURNING id`, result.VocabularyItemID).Scan(&illness).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Transaction(func(tx *gorm.DB) error {
		return repository.rerankContextualMeaningsTx(ctx, tx, result.UserVocabularyID, result.VocabularyItemID, "vi")
	}); err != nil {
		t.Fatal(err)
	}
	var ranked struct {
		MeaningID uuid.UUID
		Source    string
		Score     float64
	}
	if err := db.Raw(`SELECT vocabulary_meaning_id AS meaning_id,selection_source AS source,context_score AS score FROM vocab.user_vocabulary_meanings WHERE user_vocabulary_id=? AND selected=true AND is_primary=true`, result.UserVocabularyID).Scan(&ranked).Error; err != nil {
		t.Fatal(err)
	}
	if ranked.MeaningID != military.ID || ranked.Source != string(model.MeaningSelectionContext) || ranked.Score <= 0 {
		t.Fatalf("context ranking=%+v military=%s", ranked, military.ID)
	}

	if err := repository.SetMeaningSelection(ctx, userID, result.UserVocabularyID, []model.MeaningSelection{
		{MeaningID: military.ID, Selected: false, IsPrimary: false},
		{MeaningID: illness.ID, Selected: true, IsPrimary: true},
	}); err != nil {
		t.Fatal(err)
	}
	newContext := "The army mounted another military assault on the city."
	capture.ClientCaptureID = uuid.New()
	capture.ContextSentence = &newContext
	capture.CapturedAt = time.Now().UTC()
	if _, err := repository.SaveCapture(ctx, userID, capture); err != nil {
		t.Fatal(err)
	}
	var locked struct {
		MeaningID uuid.UUID
		Source    string
	}
	if err := db.Raw(`SELECT vocabulary_meaning_id AS meaning_id,selection_source AS source FROM vocab.user_vocabulary_meanings WHERE user_vocabulary_id=? AND selected=true AND is_primary=true`, result.UserVocabularyID).Scan(&locked).Error; err != nil {
		t.Fatal(err)
	}
	if locked.MeaningID != illness.ID || locked.Source != string(model.MeaningSelectionUser) {
		t.Fatalf("manual selection was overwritten: %+v illness=%s", locked, illness.ID)
	}

	// A later explicit sense choice made during capture is another USER action,
	// so it may intentionally replace the older manual choice. Context alone may not.
	capture.ClientCaptureID = uuid.New()
	capture.Metadata = []byte(`{"preferred_sense":{"position":1,"definition_en":"an aggressive military assault against an enemy"}}`)
	capture.CapturedAt = time.Now().UTC().Add(time.Second)
	if _, err := repository.SaveCapture(ctx, userID, capture); err != nil {
		t.Fatal(err)
	}
	var preferred struct {
		MeaningID uuid.UUID
		Source    string
	}
	if err := db.Raw(`SELECT vocabulary_meaning_id AS meaning_id,selection_source AS source FROM vocab.user_vocabulary_meanings WHERE user_vocabulary_id=? AND selected=true AND is_primary=true`, result.UserVocabularyID).Scan(&preferred).Error; err != nil {
		t.Fatal(err)
	}
	if preferred.MeaningID != military.ID || preferred.Source != string(model.MeaningSelectionUser) {
		t.Fatalf("capture preferred sense was not persisted as USER: %+v military=%s", preferred, military.ID)
	}
}

func TestPreviewCachePersistsBeforeUserSaveIntegration(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := NewRepository(db)
	ctx := context.Background()
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	word := "preview-cache-" + uuid.NewString()
	source := "preview-provider"
	phonetic := "/preview/"
	now := time.Now().UTC()
	enriched := model.EnrichmentResult{Provider: source, PrimaryPhonetic: &phonetic, Meanings: []model.EnrichedMeaning{
		{MeaningText: "nghĩa đã cache", Position: 1, SourceName: &source, Synonyms: []string{"cached"}, Metadata: []byte(`{"definition_en":"first cached definition"}`)},
		{MeaningText: "nghĩa thứ hai", Position: 2, SourceName: &source, Metadata: []byte(`{"definition_en":"second cached definition","example_en":"A cached example."}`)},
	}}
	if err := repository.CacheEnrichment(ctx, word, word, "en", "vi", model.ItemTypeWord, enriched, now); err != nil {
		t.Fatal(err)
	}

	var item struct{ ID uuid.UUID }
	if err := db.Raw(`SELECT id FROM vocab.vocabulary_items WHERE language_code='en' AND item_type='WORD' AND normalized_text=?`, word).Scan(&item).Error; err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.user_vocabularies WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.srs_profiles WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, item.ID).Error
	}()

	cached, status, found, err := repository.FindCachedEnrichment(ctx, word, "en", "vi", model.ItemTypeWord)
	if err != nil || !found || status != model.EnrichmentReady || cached.Provider != source || len(cached.Meanings) != 2 {
		t.Fatalf("preview cache was not persisted status=%s found=%v cached=%+v err=%v", status, found, cached, err)
	}
	glosses, err := repository.FindCachedGlosses(ctx, "en", "vi", []vocabrepo.LexicalGlossRequest{
		{NormalizedText: word, ItemType: model.ItemTypeWord},
		{NormalizedText: "not-cached", ItemType: model.ItemTypeWord},
	})
	if err != nil {
		t.Fatal(err)
	}
	gloss, ok := glosses[vocabrepo.LexicalGlossKey(model.ItemTypeWord, word)]
	if !ok || gloss.Status != model.EnrichmentReady || gloss.Meaning != "nghĩa đã cache" || len(gloss.Meanings) != 2 || len(glosses) != 1 {
		t.Fatalf("bulk shared gloss lookup=%+v", glosses)
	}
	if gloss.Meanings[1].Meaning != "nghĩa thứ hai" || gloss.Meanings[1].DefinitionEN != "second cached definition" || gloss.Meanings[1].ExampleEN != "A cached example." {
		t.Fatalf("bulk shared gloss senses=%+v", gloss.Meanings)
	}
	var ownersBefore int64
	if err := db.Raw(`SELECT count(*) FROM vocab.user_vocabularies WHERE vocabulary_item_id=?`, item.ID).Scan(&ownersBefore).Error; err != nil {
		t.Fatal(err)
	}
	if ownersBefore != 0 {
		t.Fatalf("preview cache unexpectedly saved the word to a user library owners=%d", ownersBefore)
	}

	capture := model.Capture{
		ClientCaptureID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", ItemType: model.ItemTypeWord,
		DisplayText: word, NormalizedText: word, SourceType: model.SourceTypeWeb,
		AnchorData: []byte(`{}`), Metadata: []byte(`{}`), CapturedAt: now.Add(time.Second),
	}
	saved, err := repository.SaveCapture(ctx, userID, capture)
	if err != nil {
		t.Fatal(err)
	}
	if saved.VocabularyItemID != item.ID {
		t.Fatalf("save did not reuse preview-cached vocabulary item cached=%s saved=%s", item.ID, saved.VocabularyItemID)
	}
	page, err := repository.ListUserVocabulary(ctx, userID, 10, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 1 || page.Items[0].PrimaryMeaning == nil || *page.Items[0].PrimaryMeaning != "nghĩa đã cache" {
		t.Fatalf("preview-cached meaning was not visible immediately after save: %+v", page.Items)
	}
	var totalJobs, actionableJobs int64
	if err := db.Raw(`SELECT count(*) FROM vocab.enrichment_jobs WHERE vocabulary_item_id=? AND translation_language_code='vi' AND job_type='LEXICAL'`, item.ID).Scan(&totalJobs).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Raw(`SELECT count(*) FROM vocab.enrichment_jobs WHERE vocabulary_item_id=? AND translation_language_code='vi' AND job_type='LEXICAL' AND status IN ('PENDING','FAILED','RUNNING')`, item.ID).Scan(&actionableJobs).Error; err != nil {
		t.Fatal(err)
	}
	if totalJobs != 1 || actionableJobs != 0 {
		t.Fatalf("saving preview-cached word scheduled another provider call total_jobs=%d actionable_jobs=%d", totalJobs, actionableJobs)
	}
}

func TestSenseSynonymsPersistAndReplaceIntegration(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := NewRepository(db)
	ctx := context.Background()
	userID := uuid.New()
	otherUserID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID, otherUserID)
	now := time.Now().UTC().Add(-time.Minute)
	capture := model.Capture{
		ClientCaptureID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", ItemType: model.ItemTypeWord,
		DisplayText: "attack", NormalizedText: "attack", SourceType: model.SourceTypeManual,
		AnchorData: []byte(`{}`), Metadata: []byte(`{}`), CapturedAt: now,
	}
	captured, err := repository.SaveCapture(ctx, userID, capture)
	if err != nil {
		t.Fatal(err)
	}
	if pendingResult, pendingStatus, found, err := repository.FindCachedEnrichment(ctx, "attack", "en", "vi", model.ItemTypeWord); err != nil || !found || pendingStatus != model.EnrichmentPending || len(pendingResult.Meanings) != 0 {
		t.Fatalf("pending enrichment lookup status=%s found=%v result=%+v err=%v", pendingStatus, found, pendingResult, err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.user_vocabularies WHERE user_id IN (?,?)`, userID, otherUserID).Error
		_ = db.Exec(`DELETE FROM vocab.srs_profiles WHERE user_id IN (?,?)`, userID, otherUserID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, captured.VocabularyItemID).Error
	}()
	prioritizeIntegrationJobs(t, db, captured.VocabularyItemID)
	job, found, err := repository.ClaimEnrichmentJob(ctx, time.Now().UTC())
	if err != nil || !found || job.VocabularyItemID != captured.VocabularyItemID {
		t.Fatalf("claim enrichment found=%v err=%v", found, err)
	}
	source := "fake-dictionary"
	result := model.EnrichmentResult{Provider: source, Meanings: []model.EnrichedMeaning{
		{MeaningText: "cuộc tấn công", Position: 1, SourceName: &source, Synonyms: []string{"assault", "raid", "Assault"}, Metadata: []byte(`{"definition_en":"an aggressive military assault"}`)},
		{MeaningText: "cơn bệnh", Position: 2, SourceName: &source, Synonyms: []string{"episode", "bout"}, Metadata: []byte(`{"definition_en":"a sudden episode of illness"}`)},
	}}
	if err := repository.CompleteEnrichment(ctx, job, result, time.Now().UTC()); err != nil {
		t.Fatal(err)
	}
	detail, err := repository.GetVocabularyDetail(ctx, userID, captured.UserVocabularyID)
	if err != nil {
		t.Fatal(err)
	}
	if len(detail.Meanings) != 2 || len(detail.Meanings[0].Synonyms) != 2 || len(detail.Meanings[1].Synonyms) != 2 {
		t.Fatalf("sense synonyms=%+v", detail.Meanings)
	}
	if detail.Meanings[0].Synonyms[0] != "assault" || detail.Meanings[0].Synonyms[1] != "raid" || detail.Meanings[1].Synonyms[0] != "episode" {
		t.Fatalf("synonyms leaked or reordered across senses: %+v", detail.Meanings)
	}
	var relationCount int64
	if err := db.Raw(`SELECT count(*) FROM vocab.vocabulary_lexical_relations rel JOIN vocab.vocabulary_meanings vm ON vm.id=rel.source_meaning_id WHERE vm.vocabulary_item_id=? AND rel.relation_type='SYNONYM'`, captured.VocabularyItemID).Scan(&relationCount).Error; err != nil {
		t.Fatal(err)
	}
	if relationCount != 4 {
		t.Fatalf("expected 4 deduplicated synonym relations, got %d", relationCount)
	}
	cached, cacheStatus, found, err := repository.FindCachedEnrichment(ctx, "attack", "en", "vi", model.ItemTypeWord)
	if err != nil || !found || cacheStatus != model.EnrichmentReady {
		t.Fatalf("cached enrichment status=%s found=%v err=%v", cacheStatus, found, err)
	}
	if cached.Provider != source || cached.Partial || len(cached.Meanings) != 2 || len(cached.Meanings[0].Synonyms) != 2 || cached.Meanings[0].Synonyms[0] != "assault" {
		t.Fatalf("cached enrichment=%+v", cached)
	}
	if _, _, found, err := repository.FindCachedEnrichment(ctx, "attack", "en", "en", model.ItemTypeWord); err != nil || found {
		t.Fatalf("unexpected cache hit for wrong target language found=%v err=%v", found, err)
	}

	otherCapture := capture
	otherCapture.ClientCaptureID = uuid.New()
	otherCapture.CapturedAt = time.Now().UTC()
	other, err := repository.SaveCapture(ctx, otherUserID, otherCapture)
	if err != nil {
		t.Fatalf("save cached term for another user: %v", err)
	}
	if other.VocabularyItemID != captured.VocabularyItemID {
		t.Fatalf("cached save created another vocabulary item: first=%s other=%s", captured.VocabularyItemID, other.VocabularyItemID)
	}
	var totalJobs, actionableJobs int64
	if err := db.Raw(`SELECT count(*) FROM vocab.enrichment_jobs WHERE vocabulary_item_id=? AND translation_language_code='vi' AND job_type='LEXICAL' AND enrichment_version=?`, captured.VocabularyItemID, model.CurrentEnrichmentVersion).Scan(&totalJobs).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Raw(`SELECT count(*) FROM vocab.enrichment_jobs WHERE vocabulary_item_id=? AND translation_language_code='vi' AND job_type='LEXICAL' AND enrichment_version=? AND status IN ('PENDING','FAILED','RUNNING')`, captured.VocabularyItemID, model.CurrentEnrichmentVersion).Scan(&actionableJobs).Error; err != nil {
		t.Fatal(err)
	}
	if totalJobs != 1 || actionableJobs != 0 {
		t.Fatalf("saving cached term requeued enrichment total_jobs=%d actionable_jobs=%d", totalJobs, actionableJobs)
	}

	result.Meanings[0].Synonyms = []string{"offensive"}
	result.Meanings[1].Synonyms = nil
	if err := repository.CompleteEnrichment(ctx, job, result, time.Now().UTC().Add(time.Second)); err != nil {
		t.Fatal(err)
	}
	detail, err = repository.GetVocabularyDetail(ctx, userID, captured.UserVocabularyID)
	if err != nil {
		t.Fatal(err)
	}
	if len(detail.Meanings[0].Synonyms) != 1 || detail.Meanings[0].Synonyms[0] != "offensive" || len(detail.Meanings[1].Synonyms) != 0 {
		t.Fatalf("reenrichment did not replace stale synonyms: %+v", detail.Meanings)
	}
}

func TestSenseScopedLearningCardsIntegration(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := NewRepository(db)
	ctx := context.Background()
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	now := time.Now().UTC().Add(-time.Minute)
	capture := model.Capture{
		ClientCaptureID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", ItemType: model.ItemTypeWord,
		DisplayText: "bank", NormalizedText: "bank", SourceType: model.SourceTypeManual,
		AnchorData: []byte(`{}`), Metadata: []byte(`{}`), CapturedAt: now,
	}
	captured, err := repository.SaveCapture(ctx, userID, capture)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.user_vocabularies WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.srs_profiles WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, captured.VocabularyItemID).Error
	}()

	var financial, river struct{ ID uuid.UUID }
	if err := db.Raw(`INSERT INTO vocab.vocabulary_meanings(vocabulary_item_id,meaning_language_code,part_of_speech,meaning_text,position,metadata) VALUES (?,'vi','noun','ngân hàng',1,'{"definition_en":"a financial institution that holds money"}'::jsonb) RETURNING id`, captured.VocabularyItemID).Scan(&financial).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Raw(`INSERT INTO vocab.vocabulary_meanings(vocabulary_item_id,meaning_language_code,part_of_speech,meaning_text,position,metadata) VALUES (?,'vi','noun','bờ sông',2,'{"definition_en":"the land alongside a river"}'::jsonb) RETURNING id`, captured.VocabularyItemID).Scan(&river).Error; err != nil {
		t.Fatal(err)
	}
	if err := repository.SetMeaningSelection(ctx, userID, captured.UserVocabularyID, []model.MeaningSelection{
		{MeaningID: financial.ID, Selected: true},
		{MeaningID: river.ID, Selected: true, IsPrimary: true},
	}); err != nil {
		t.Fatal(err)
	}

	type cardRow struct {
		ID        uuid.UUID
		MeaningID uuid.UUID
		Enabled   bool
		State     string
		Version   int64
	}
	var cards []cardRow
	if err := db.Raw(`
		SELECT sc.id,sc.vocabulary_meaning_id AS meaning_id,sc.enabled,rs.state,rs.version
		FROM vocab.study_cards sc JOIN vocab.review_schedules rs ON rs.card_id=sc.id
		WHERE sc.user_vocabulary_id=? AND sc.card_type='RECALL_MEANING'
		ORDER BY sc.vocabulary_meaning_id`, captured.UserVocabularyID).Scan(&cards).Error; err != nil {
		t.Fatal(err)
	}
	if len(cards) != 2 || !cards[0].Enabled || !cards[1].Enabled || cards[0].MeaningID == cards[1].MeaningID {
		t.Fatalf("sense cards=%+v", cards)
	}
	cardByMeaning := map[uuid.UUID]cardRow{cards[0].MeaningID: cards[0], cards[1].MeaningID: cards[1]}
	if cardByMeaning[river.ID].ID != captured.CardID {
		t.Fatalf("original capture card was not bound to selected primary sense: capture=%s cards=%+v", captured.CardID, cards)
	}

	newCards, err := repository.GetNewCards(ctx, userID, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(newCards) != 2 {
		t.Fatalf("new sense cards=%+v", newCards)
	}
	meaningByID := map[uuid.UUID]string{}
	for _, card := range newCards {
		if card.VocabularyMeaningID == nil || card.PrimaryMeaning == nil {
			t.Fatalf("sense identity/meaning missing from study card: %+v", card)
		}
		meaningByID[*card.VocabularyMeaningID] = *card.PrimaryMeaning
	}
	if meaningByID[financial.ID] != "ngân hàng" || meaningByID[river.ID] != "bờ sông" {
		t.Fatalf("study cards did not bind their own meanings: %+v", meaningByID)
	}

	if err := repository.SetMeaningSelection(ctx, userID, captured.UserVocabularyID, []model.MeaningSelection{
		{MeaningID: financial.ID, Selected: false},
		{MeaningID: river.ID, Selected: true, IsPrimary: true},
	}); err != nil {
		t.Fatal(err)
	}
	var disabled bool
	if err := db.Raw(`SELECT NOT enabled FROM vocab.study_cards WHERE user_vocabulary_id=? AND vocabulary_meaning_id=? AND card_type='RECALL_MEANING'`, captured.UserVocabularyID, financial.ID).Scan(&disabled).Error; err != nil {
		t.Fatal(err)
	}
	if !disabled {
		t.Fatal("unselected sense card remained enabled")
	}

	if err := repository.SetMeaningSelection(ctx, userID, captured.UserVocabularyID, []model.MeaningSelection{
		{MeaningID: financial.ID, Selected: true, IsPrimary: true},
		{MeaningID: river.ID, Selected: true},
	}); err != nil {
		t.Fatal(err)
	}
	var restored cardRow
	if err := db.Raw(`SELECT sc.id,sc.vocabulary_meaning_id AS meaning_id,sc.enabled,rs.state,rs.version FROM vocab.study_cards sc JOIN vocab.review_schedules rs ON rs.card_id=sc.id WHERE sc.user_vocabulary_id=? AND sc.vocabulary_meaning_id=? AND sc.card_type='RECALL_MEANING'`, captured.UserVocabularyID, financial.ID).Scan(&restored).Error; err != nil {
		t.Fatal(err)
	}
	if !restored.Enabled || restored.ID != cardByMeaning[financial.ID].ID || restored.Version != cardByMeaning[financial.ID].Version {
		t.Fatalf("reselected sense did not preserve its card/schedule: before=%+v after=%+v", cardByMeaning[financial.ID], restored)
	}

	replay, err := repository.SaveCapture(ctx, userID, capture)
	if err != nil || !replay.IdempotentReplay || replay.CardID != captured.CardID {
		t.Fatalf("capture replay identity changed after sense edits: first=%+v replay=%+v err=%v", captured, replay, err)
	}
}

func TestEnrichmentVersionIgnoresAndCannotCompleteStaleJobs(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := NewRepository(db)
	ctx := context.Background()
	word := "versioned-" + uuid.NewString()
	var item struct{ ID uuid.UUID }
	if err := db.Raw(`INSERT INTO vocab.vocabulary_items(language_code,item_type,display_text,normalized_text) VALUES ('en','WORD',?,?) RETURNING id`, word, word).Scan(&item).Error; err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.enrichment_jobs WHERE vocabulary_item_id=?`, item.ID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_enrichments WHERE vocabulary_item_id=?`, item.ID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, item.ID).Error
	}()
	if err := db.Exec(`INSERT INTO vocab.vocabulary_enrichments(vocabulary_item_id,translation_language_code,status,enrichment_version) VALUES (?,'vi','PENDING',?)`, item.ID, model.CurrentEnrichmentVersion).Error; err != nil {
		t.Fatal(err)
	}
	var staleJob, currentJob struct{ ID uuid.UUID }
	if err := db.Raw(`INSERT INTO vocab.enrichment_jobs(vocabulary_item_id,translation_language_code,job_type,enrichment_version,status,attempts,next_attempt_at) VALUES (?,'vi','LEXICAL',1,'PENDING',0,now()-interval '1 hour') RETURNING id`, item.ID).Scan(&staleJob).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Raw(`INSERT INTO vocab.enrichment_jobs(vocabulary_item_id,translation_language_code,job_type,enrichment_version,status,attempts,next_attempt_at) VALUES (?,'vi','LEXICAL',?,'PENDING',0,now()-interval '1 hour') RETURNING id`, item.ID, model.CurrentEnrichmentVersion).Scan(&currentJob).Error; err != nil {
		t.Fatal(err)
	}

	prioritizeIntegrationJobs(t, db, item.ID)
	claimed, found, err := repository.ClaimEnrichmentJob(ctx, time.Now().UTC())
	if err != nil || !found || claimed.ID != currentJob.ID || claimed.EnrichmentVersion != model.CurrentEnrichmentVersion {
		t.Fatalf("claimed stale version found=%v err=%v job=%+v current=%s", found, err, claimed, currentJob.ID)
	}

	staleResult := model.EnrichmentResult{Provider: "stale", Meanings: []model.EnrichedMeaning{{MeaningText: "stale meaning", Position: 1}}}
	if err := repository.CompleteEnrichment(ctx, model.EnrichmentJob{
		ID: staleJob.ID, VocabularyItemID: item.ID, TranslationLanguage: "vi", EnrichmentVersion: 1,
	}, staleResult, time.Now().UTC()); err != nil {
		t.Fatal(err)
	}
	var staleState struct {
		Status        string
		LastErrorCode *string
	}
	if err := db.Raw(`SELECT status,last_error_code FROM vocab.enrichment_jobs WHERE id=?`, staleJob.ID).Scan(&staleState).Error; err != nil {
		t.Fatal(err)
	}
	if staleState.Status != "DONE" || staleState.LastErrorCode == nil || *staleState.LastErrorCode != "STALE_ENRICHMENT_VERSION" {
		t.Fatalf("stale job state=%+v", staleState)
	}
	var staleMeaningCount int64
	if err := db.Raw(`SELECT count(*) FROM vocab.vocabulary_meanings WHERE vocabulary_item_id=? AND meaning_text='stale meaning'`, item.ID).Scan(&staleMeaningCount).Error; err != nil {
		t.Fatal(err)
	}
	if staleMeaningCount != 0 {
		t.Fatalf("stale version mutated canonical meanings count=%d", staleMeaningCount)
	}

	freshResult := model.EnrichmentResult{Provider: "fresh", Meanings: []model.EnrichedMeaning{{MeaningText: "fresh meaning", Position: 1}}}
	if err := repository.CompleteEnrichment(ctx, claimed, freshResult, time.Now().UTC()); err != nil {
		t.Fatal(err)
	}
	var meaning string
	if err := db.Raw(`SELECT meaning_text FROM vocab.vocabulary_meanings WHERE vocabulary_item_id=? AND meaning_language_code='vi' AND position=1`, item.ID).Scan(&meaning).Error; err != nil {
		t.Fatal(err)
	}
	if meaning != "fresh meaning" {
		t.Fatalf("fresh v2 result not persisted: %q", meaning)
	}

	var verified struct{ ID uuid.UUID }
	if err := db.Raw(`UPDATE vocab.vocabulary_meanings SET meaning_text='curated meaning',is_verified=true WHERE vocabulary_item_id=? AND meaning_language_code='vi' AND position=1 RETURNING id`, item.ID).Scan(&verified).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO vocab.vocabulary_lexical_relations(source_meaning_id,relation_type,target_text,normalized_target_text,position,source_name) VALUES (?,'SYNONYM','curated synonym','curated synonym',1,'curated')`, verified.ID).Error; err != nil {
		t.Fatal(err)
	}
	providerOverwrite := model.EnrichmentResult{Provider: "provider", Meanings: []model.EnrichedMeaning{{MeaningText: "provider overwrite", Position: 1, Synonyms: []string{"provider synonym"}}}}
	if err := repository.CompleteEnrichment(ctx, claimed, providerOverwrite, time.Now().UTC()); err != nil {
		t.Fatal(err)
	}
	var protected struct {
		MeaningText string
		IsVerified  bool
	}
	if err := db.Raw(`SELECT meaning_text,is_verified FROM vocab.vocabulary_meanings WHERE id=?`, verified.ID).Scan(&protected).Error; err != nil {
		t.Fatal(err)
	}
	if protected.MeaningText != "curated meaning" || !protected.IsVerified {
		t.Fatalf("verified canonical meaning was overwritten: %+v", protected)
	}
	var relations []string
	if err := db.Raw(`SELECT target_text FROM vocab.vocabulary_lexical_relations WHERE source_meaning_id=? ORDER BY position,id`, verified.ID).Scan(&relations).Error; err != nil {
		t.Fatal(err)
	}
	if len(relations) != 1 || relations[0] != "curated synonym" {
		t.Fatalf("verified lexical relations were overwritten: %v", relations)
	}
}

func TestEnrichmentClaimLeaseRecoversStaleRunningJob(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := NewRepository(db)
	ctx := context.Background()
	var item struct{ ID uuid.UUID }
	word := "lease-" + uuid.NewString()
	if err := db.Raw(`INSERT INTO vocab.vocabulary_items(language_code,item_type,display_text,normalized_text) VALUES ('en','WORD',?,?) RETURNING id`, word, word).Scan(&item).Error; err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.enrichment_jobs WHERE vocabulary_item_id=?`, item.ID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_enrichments WHERE vocabulary_item_id=?`, item.ID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, item.ID).Error
	}()
	if err := db.Exec(`INSERT INTO vocab.vocabulary_enrichments(vocabulary_item_id,translation_language_code,status,enrichment_version) VALUES (?,'vi','PENDING',1)`, item.ID).Error; err != nil {
		t.Fatal(err)
	}
	var expected struct{ ID uuid.UUID }
	if err := db.Raw(`INSERT INTO vocab.enrichment_jobs(vocabulary_item_id,translation_language_code,job_type,enrichment_version,status,attempts,next_attempt_at) VALUES (?,'vi','LEXICAL',1,'PENDING',0,now()-interval '1 hour') RETURNING id`, item.ID).Scan(&expected).Error; err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC()
	prioritizeIntegrationJobs(t, db, item.ID)
	first, found, err := repository.ClaimEnrichmentJob(ctx, now)
	if err != nil || !found || first.ID != expected.ID || first.Attempts != 1 {
		t.Fatalf("first claim found=%v err=%v job=%+v expected=%s", found, err, first, expected.ID)
	}
	staleAt := now.Add(-enrichmentClaimLease - time.Second)
	if err := db.Exec(`UPDATE vocab.enrichment_jobs SET claimed_at=?,next_attempt_at=? WHERE id=?`, staleAt, now.Add(24*time.Hour), expected.ID).Error; err != nil {
		t.Fatal(err)
	}
	second, found, err := repository.ClaimEnrichmentJob(ctx, now)
	if err != nil || !found || second.ID != expected.ID || second.Attempts != 2 {
		t.Fatalf("stale reclaim found=%v err=%v job=%+v expected=%s", found, err, second, expected.ID)
	}
}
