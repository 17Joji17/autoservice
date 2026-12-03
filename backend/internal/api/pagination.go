package api

import (
	"strconv"

	"github.com/gin-gonic/gin"
)

type pagination struct {
	Limit  int
	Offset int
}

func readPagination(c *gin.Context, defaultLimit int) (pagination, bool) {
	page := pagination{Limit: defaultLimit}
	for _, field := range []struct {
		name     string
		value    *int
		min, max int
	}{
		{"limit", &page.Limit, 1, 200},
		{"offset", &page.Offset, 0, 2147483647},
	} {
		if values, present := c.Request.URL.Query()[field.name]; present {
			if len(values) != 1 {
				fail(c, 400, "invalid_pagination", "Pagination parameters must not be repeated")
				return pagination{}, false
			}
			value, err := strconv.ParseInt(values[0], 10, 32)
			if err != nil || value < int64(field.min) || value > int64(field.max) {
				fail(c, 400, "invalid_pagination", "limit must be 1..200 and offset must be 0..2147483647")
				return pagination{}, false
			}
			*field.value = int(value)
		}
	}
	return page, true
}

// Queries request one extra row to detect the next page without a COUNT query.
func (page pagination) writeHeaders(c *gin.Context, count int) {
	hasMore := count > page.Limit
	c.Header("X-Page-Limit", strconv.Itoa(page.Limit))
	c.Header("X-Page-Offset", strconv.Itoa(page.Offset))
	c.Header("X-Has-More", strconv.FormatBool(hasMore))
	if hasMore {
		c.Header("X-Next-Offset", strconv.Itoa(page.Offset+page.Limit))
	}
}
