package core

import (
	"encoding/json"
	"testing"
)

func TestMoneyJSON(t *testing.T) {
	for _, tc := range []struct {
		input  string
		cents  int64
		output string
	}{
		{"0", 0, "0.00"}, {"25.5", 2550, "25.50"}, {"10000000.01", 1000000001, "10000000.01"},
	} {
		var got Money
		if err := json.Unmarshal([]byte(tc.input), &got); err != nil {
			t.Fatalf("%s: %v", tc.input, err)
		}
		if got.Cents() != tc.cents {
			t.Fatalf("%s: cents=%d", tc.input, got.Cents())
		}
		encoded, err := json.Marshal(got)
		if err != nil || string(encoded) != tc.output {
			t.Fatalf("%s: marshalled %q, %v", tc.input, encoded, err)
		}
	}
	for _, invalid := range []string{`"1.00"`, "-1", "1.234", "01", "1e3"} {
		var got Money
		if json.Unmarshal([]byte(invalid), &got) == nil {
			t.Fatalf("accepted %s", invalid)
		}
	}
}

func TestOrderTransitions(t *testing.T) {
	allowed := [][2]string{{"created", "in_progress"}, {"created", "cancelled"}, {"in_progress", "completed"}, {"in_progress", "cancelled"}}
	for _, pair := range allowed {
		if !ValidOrderTransition(pair[0], pair[1]) {
			t.Fatalf("rejected %v", pair)
		}
	}
	for _, pair := range [][2]string{{"created", "completed"}, {"completed", "created"}, {"cancelled", "in_progress"}, {"in_progress", "created"}} {
		if ValidOrderTransition(pair[0], pair[1]) {
			t.Fatalf("accepted %v", pair)
		}
	}
}

func TestPricingIncludesBaseServiceOnce(t *testing.T) {
	works, parts, total := Price([]Line{{Quantity: 1, UnitPrice: 250000}, {Quantity: 2, UnitPrice: 50000}}, []Line{{Quantity: 3, UnitPrice: 80000}})
	if works != 350000 || parts != 240000 || total != 590000 {
		t.Fatalf("got works=%d parts=%d total=%d", works, parts, total)
	}
}
