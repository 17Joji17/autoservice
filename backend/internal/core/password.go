package core

import "unicode/utf8"

// ValidPassword applies the same Unicode minimum and bcrypt byte limit everywhere.
func ValidPassword(password string) bool {
	return utf8.RuneCountInString(password) >= 8 && len(password) <= 72
}
