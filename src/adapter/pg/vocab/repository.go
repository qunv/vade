package vocab

import (
	"gorm.io/gorm"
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
