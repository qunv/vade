package app

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

type fakeLibraryRepo struct {
	query  model.LibraryQuery
	update model.LibraryUpdate
	item   model.LibraryItem
	err    error
}

func (f *fakeLibraryRepo) SearchLibrary(_ context.Context, _ uuid.UUID, q model.LibraryQuery) (model.LibraryPage, error) {
	f.query = q
	return model.LibraryPage{Items: []model.LibraryItem{f.item}, Total: 1}, f.err
}
func (f *fakeLibraryRepo) UpdateLibraryItem(_ context.Context, _ uuid.UUID, _ uuid.UUID, u model.LibraryUpdate) (model.LibraryItem, error) {
	f.update = u
	return f.item, f.err
}

func TestLibrarySearchNormalizesFilterContract(t *testing.T) {
	repo := &fakeLibraryRepo{}
	svc := NewLibraryService(repo)
	_, err := svc.Search(context.Background(), uuid.New(), model.LibraryQuery{Query: " resilient ", Status: " active ", LearningState: " difficult ", Sort: " alpha ", Limit: 25})
	if err != nil {
		t.Fatal(err)
	}
	if repo.query.Query != "resilient" || repo.query.Status != "ACTIVE" || repo.query.LearningState != "DIFFICULT" || repo.query.Sort != "alpha" {
		t.Fatalf("query=%+v", repo.query)
	}
}

func TestLibraryUpdateNormalizesAndDeduplicatesTags(t *testing.T) {
	repo := &fakeLibraryRepo{}
	svc := NewLibraryService(repo)
	tags := []string{" IELTS ", "news", "ielts", " News "}
	note := "  remember this  "
	_, err := svc.Update(context.Background(), uuid.New(), uuid.New(), model.LibraryUpdate{Version: 3, PersonalNote: &note, Tags: &tags})
	if err != nil {
		t.Fatal(err)
	}
	if repo.update.PersonalNote == nil || *repo.update.PersonalNote != "remember this" {
		t.Fatalf("note=%v", repo.update.PersonalNote)
	}
	if repo.update.Tags == nil || len(*repo.update.Tags) != 2 || (*repo.update.Tags)[0] != "IELTS" || (*repo.update.Tags)[1] != "news" {
		t.Fatalf("tags=%v", repo.update.Tags)
	}
}

func TestLibraryRejectsAmbiguousOrRepositoryInvalidCursor(t *testing.T) {
	svc := NewLibraryService(&fakeLibraryRepo{})
	if _, err := svc.Search(context.Background(), uuid.New(), model.LibraryQuery{Cursor: "opaque", Offset: 10}); !errors.Is(err, ErrInvalidLibraryRequest) {
		t.Fatalf("cursor+offset err=%v", err)
	}
	repository := &fakeLibraryRepo{err: vocabrepo.ErrInvalidLibraryCursor}
	svc = NewLibraryService(repository)
	if _, err := svc.Search(context.Background(), uuid.New(), model.LibraryQuery{Cursor: "opaque"}); !errors.Is(err, ErrInvalidLibraryRequest) {
		t.Fatalf("repository cursor err=%v", err)
	}
}

func TestLibraryRejectsInvalidStateAndVersion(t *testing.T) {
	svc := NewLibraryService(&fakeLibraryRepo{})
	if _, err := svc.Search(context.Background(), uuid.New(), model.LibraryQuery{LearningState: "OVERDUE"}); !errors.Is(err, ErrInvalidLibraryRequest) {
		t.Fatalf("search err=%v", err)
	}
	if _, err := svc.Update(context.Background(), uuid.New(), uuid.New(), model.LibraryUpdate{Version: 0}); !errors.Is(err, ErrInvalidLibraryRequest) {
		t.Fatalf("update err=%v", err)
	}
	if _, err := svc.Update(context.Background(), uuid.New(), uuid.New(), model.LibraryUpdate{Version: 1}); !errors.Is(err, ErrInvalidLibraryRequest) {
		t.Fatalf("empty update err=%v", err)
	}
}
