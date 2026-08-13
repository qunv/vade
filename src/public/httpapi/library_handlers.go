package httpapi

import (
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type libraryUpdateRequest struct {
	Version       int64     `json:"version" binding:"required,min=1"`
	CustomMeaning *string   `json:"custom_meaning"`
	PersonalNote  *string   `json:"personal_note"`
	Favorite      *bool     `json:"favorite"`
	Status        *string   `json:"status"`
	Tags          *[]string `json:"tags"`
}

func (s *apiServer) searchLibrary(c *gin.Context) {
	limit, ok := queryLimit(c)
	if !ok {
		return
	}
	offset := 0
	if raw := c.Query("offset"); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil {
			writeError(c, 400, errInvalidLibrary)
			return
		}
		offset = value
	}
	favorite := false
	if raw := c.Query("favorite"); raw != "" {
		value, err := strconv.ParseBool(raw)
		if err != nil {
			writeError(c, 400, errInvalidLibrary)
			return
		}
		favorite = value
	}
	page, err := s.library.Search(c, currentUser(c), model.LibraryQuery{
		Query: c.Query("q"), Status: c.Query("status"), LearningState: c.Query("learning_state"),
		FavoriteOnly: favorite, Tag: c.Query("tag"), Sort: c.Query("sort"), Limit: limit, Offset: offset, Cursor: c.Query("cursor"),
		Now: time.Now().UTC(),
	})
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	items := make([]gin.H, 0, len(page.Items))
	for _, item := range page.Items {
		items = append(items, libraryItemResponse(item))
	}
	writeOK(c, gin.H{"items": items, "total": page.Total, "limit": limitOrDefault(limit), "offset": offset, "next_cursor": page.NextCursor})
}

func (s *apiServer) updateLibraryItem(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		writeError(c, 400, errInvalidLibrary)
		return
	}
	var req libraryUpdateRequest
	if c.ShouldBindJSON(&req) != nil {
		writeError(c, 400, errInvalidLibrary)
		return
	}
	item, err := s.library.Update(c, currentUser(c), id, model.LibraryUpdate{
		Version: req.Version, CustomMeaning: req.CustomMeaning, PersonalNote: req.PersonalNote,
		Favorite: req.Favorite, Status: req.Status, Tags: req.Tags,
	})
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, libraryItemResponse(item))
}

func libraryItemResponse(item model.LibraryItem) gin.H {
	row := vocabularyListItemResponse(item.UserVocabulary)
	row["favorite"] = item.Favorite
	row["version"] = item.Version
	row["tags"] = item.Tags
	row["lapses"] = item.Lapses
	row["scheduled_days"] = item.ScheduledDays
	row["learning_state"] = item.SemanticState
	row["archived_at"] = formatTimePtr(item.ArchivedAt)
	return row
}

func limitOrDefault(limit int) int {
	if limit == 0 {
		return 50
	}
	return limit
}
