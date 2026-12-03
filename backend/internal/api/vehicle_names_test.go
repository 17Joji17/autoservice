package api

import "testing"

func TestNormalizeVehicleName(t *testing.T) {
	for _, tc := range []struct {
		input, want string
		model       bool
	}{
		{"  toyota  ", "Toyota", false}, {"camry", "Camry", true}, {"CAMRY", "Camry", true},
		{"bmw", "BMW", false}, {"mini", "MINI", false}, {"mercedes benz", "Mercedes-Benz", false},
		{"land   rover", "Land Rover", false}, {"land cruiser", "Land Cruiser", true},
		{"cx-5", "CX-5", true}, {"rav4", "RAV4", true}, {"x5", "X5", true}, {"i30", "i30", true},
		{"McLaren", "McLaren", false}, {"e-tron", "e-tron", true}, {"ваз", "ВАЗ", false}, {"camry 2020", "Camry 2020", true},
	} {
		if got := normalizeVehicleName(tc.input, tc.model); got != tc.want {
			t.Errorf("%q: got %q, want %q", tc.input, got, tc.want)
		}
	}
}
