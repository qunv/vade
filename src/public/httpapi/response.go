package httpapi

import "github.com/gin-gonic/gin"

type responseMeta struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

func writeOK(c *gin.Context, data any) {
	c.JSON(200, gin.H{"meta": responseMeta{Code: 200, Message: "Successful"}, "data": data})
}

func writeError(c *gin.Context, status int, message string) {
	c.JSON(status, gin.H{"meta": responseMeta{Code: status, Message: message}, "message": message})
}

func writeErrorWithData(c *gin.Context, status int, message string, data any) {
	c.JSON(status, gin.H{"meta": responseMeta{Code: status, Message: message}, "message": message, "data": data})
}
