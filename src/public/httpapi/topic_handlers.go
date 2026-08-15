package httpapi

import (
	"time"

	"github.com/gin-gonic/gin"
	"vade.dev/core/vocab/model"
)

type topicSaveRequest struct {
	SourceLanguage      string   `json:"source_language" binding:"required"`
	TranslationLanguage string   `json:"translation_language" binding:"required"`
	EntryIDs            []string `json:"entry_ids" binding:"required,min=1,max=50"`
}

func (s *apiServer) listVocabularyTopics(c *gin.Context) {
	sourceLanguage, translationLanguage, ok := topicQueryLanguages(c)
	if !ok {
		return
	}
	catalog, err := s.topics.List(c, currentUser(c), sourceLanguage, translationLanguage)
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	items := make([]gin.H, 0, len(catalog.Items))
	for _, topic := range catalog.Items {
		items = append(items, topicSummaryResponse(topic))
	}
	out := gin.H{"items": items, "source_language": sourceLanguage, "translation_language": translationLanguage}
	addTopicCatalogMeta(out, catalog.TopicCatalogMeta)
	writeOK(c, out)
}

func (s *apiServer) getVocabularyTopic(c *gin.Context) {
	sourceLanguage, translationLanguage, ok := topicQueryLanguages(c)
	if !ok {
		return
	}
	topic, err := s.topics.Detail(c, currentUser(c), c.Param("slug"), sourceLanguage, translationLanguage)
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	entries := make([]gin.H, 0, len(topic.Entries))
	for _, entry := range topic.Entries {
		entries = append(entries, gin.H{
			"id": entry.ID, "text": entry.Text, "meaning": entry.Meaning,
			"part_of_speech": entry.PartOfSpeech, "item_type": entry.ItemType, "saved": entry.Saved,
			"frequency_zipf": entry.FrequencyZipf, "frequency_band": entry.FrequencyBand,
			"cefr_level": entry.CEFRLevel,
		})
	}
	out := topicSummaryResponse(topic.TopicSummary)
	addTopicCatalogMeta(out, topic.TopicCatalogMeta)
	out["entries"] = entries
	out["remaining_count"] = topic.RemainingCount
	out["batch_size"] = topic.BatchSize
	out["has_more"] = topic.HasMore
	writeOK(c, out)
}

func (s *apiServer) saveVocabularyTopic(c *gin.Context) {
	var req topicSaveRequest
	if c.ShouldBindJSON(&req) != nil {
		writeError(c, 400, errInvalidTopic)
		return
	}
	result, err := s.topics.Save(c, currentUser(c), c.Param("slug"), req.EntryIDs, model.LanguageCode(req.SourceLanguage), model.LanguageCode(req.TranslationLanguage), time.Now().UTC())
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	userVocabulary := make(map[string]string, len(result.UserVocabulary))
	for entryID, id := range result.UserVocabulary {
		userVocabulary[entryID] = id.String()
	}
	writeOK(c, gin.H{
		"added_ids": result.AddedIDs, "already_saved_ids": result.AlreadySavedIDs,
		"added_count": len(result.AddedIDs), "already_saved_count": len(result.AlreadySavedIDs),
		"user_vocabulary": userVocabulary,
	})
}

func topicQueryLanguages(c *gin.Context) (model.LanguageCode, model.LanguageCode, bool) {
	sourceLanguage := model.LanguageCode(c.Query("source_language"))
	translationLanguage := model.LanguageCode(c.Query("translation_language"))
	if sourceLanguage == "" || translationLanguage == "" {
		writeError(c, 400, errInvalidTopic)
		return "", "", false
	}
	return sourceLanguage, translationLanguage, true
}

func topicSummaryResponse(topic model.TopicSummary) gin.H {
	return gin.H{
		"slug": topic.Slug, "source_language": topic.SourceLanguage, "translation_language": topic.TranslationLanguage,
		"word_count": topic.WordCount, "saved_count": topic.SavedCount,
	}
}

func addTopicCatalogMeta(out gin.H, meta model.TopicCatalogMeta) {
	if meta.CatalogVersion == "" {
		return
	}
	out["catalog_version"] = meta.CatalogVersion
	out["curation"] = gin.H{"method": meta.Curation.Method, "meaning_source": meta.Curation.MeaningSource}
	out["frequency_source"] = topicSourceResponse(meta.FrequencySource)
	if meta.CEFRSource != nil {
		out["cefr_source"] = topicSourceResponse(*meta.CEFRSource)
	} else {
		out["cefr_source"] = nil
	}
}

func topicSourceResponse(source model.TopicSource) gin.H {
	return gin.H{
		"id": source.ID, "name": source.Name, "version": source.Version, "metric": source.Metric,
		"attribution": source.Attribution, "license_note": source.LicenseNote,
	}
}
