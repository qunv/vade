package vocab

import (
	"gorm.io/gorm"
	readingprovider "vade.dev/core/reading/provider"
	vocabrepo "vade.dev/core/vocab/repo"
)

type Repository struct {
	db *gorm.DB
}

func NewRepository(db *gorm.DB) *Repository {
	return &Repository{db: db}
}

func NewVocabularyRepository(db *gorm.DB) vocabrepo.VocabularyRepository {
	return &Repository{db: db}
}

func NewClientRepository(db *gorm.DB) vocabrepo.ClientRepository {
	return &Repository{db: db}
}

var _ vocabrepo.VocabularyRepository = (*Repository)(nil)
var _ vocabrepo.ClientRepository = (*Repository)(nil)
var _ vocabrepo.TopicRepository = (*Repository)(nil)
var _ vocabrepo.PracticeRepository = (*Repository)(nil)

var _ readingprovider.LearnerVocabularyReader = (*Repository)(nil)
