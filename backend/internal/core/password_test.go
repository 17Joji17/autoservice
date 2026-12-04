package core

import (
	"strings"
	"testing"
)

func TestValidPassword(t *testing.T) {
	for _, tc := range []struct {
		password string
		valid    bool
	}{
		{"Иван", false}, {"1234567", false}, {"пароль12", true},
		{strings.Repeat("я", 36), true}, {strings.Repeat("я", 37), false},
		{strings.Repeat("🚗", 7), false}, {strings.Repeat("🚗", 18), true},
		{strings.Repeat("🚗", 19), false}, {"        ", true},
	} {
		if got := ValidPassword(tc.password); got != tc.valid {
			t.Errorf("password %q: got %v want %v", tc.password, got, tc.valid)
		}
	}
}
