package api

import (
	"strings"
	"unicode"
)

// Keep known spellings; a vehicle catalogue is not required for free-form names.
var vehicleBrandNames = map[string]string{
	"bmw": "BMW", "mini": "MINI", "gmc": "GMC", "byd": "BYD", "mg": "MG", "ваз": "ВАЗ", "уаз": "УАЗ", "газ": "ГАЗ",
	"mercedes benz": "Mercedes-Benz", "mercedes-benz": "Mercedes-Benz", "mercedes": "Mercedes-Benz",
	"land rover": "Land Rover", "alfa romeo": "Alfa Romeo", "rolls royce": "Rolls-Royce", "rolls-royce": "Rolls-Royce",
	"volkswagen": "Volkswagen", "vw": "Volkswagen", "lada": "Lada", "автоваз": "Lada", "лада": "Лада",
}

var vehicleModelNames = map[string]string{
	"rav4": "RAV4", "rav-4": "RAV4", "cr-v": "CR-V", "hr-v": "HR-V", "cx-5": "CX-5", "cx-30": "CX-30",
	"cx-7": "CX-7", "cx-9": "CX-9", "mx-5": "MX-5", "c-hr": "C-HR", "rx-8": "RX-8", "gt-r": "GT-R",
	"i10": "i10", "i20": "i20", "i30": "i30", "ix": "iX", "id.3": "ID.3", "id.4": "ID.4", "e-tron": "e-tron",
	"gti": "GTI", "gtd": "GTD", "gt": "GT", "rs": "RS", "amg": "AMG", "dsg": "DSG", "tdi": "TDI", "tsi": "TSI",
}

func normalizeVehicleName(value string, model bool) string {
	value = strings.Join(strings.Fields(value), " ")
	if !model {
		if known, ok := vehicleBrandNames[strings.ToLower(value)]; ok {
			return known
		}
	}
	words := strings.Fields(value)
	for i, word := range words {
		if model {
			if known, ok := vehicleModelNames[strings.ToLower(word)]; ok {
				words[i] = known
				continue
			}
			// Alphanumeric model codes such as X5, A4 and 320D retain capitals.
			if strings.IndexFunc(word, unicode.IsDigit) >= 0 {
				words[i] = strings.ToUpper(word)
				continue
			}
		}
		// Preserve deliberate mixed case, such as McLaren or eDrive.
		if word != strings.ToLower(word) && word != strings.ToUpper(word) {
			continue
		}
		start := true
		words[i] = strings.Map(func(r rune) rune {
			if !unicode.IsLetter(r) {
				start = r == '-' || r == '–'
				return r
			}
			if start {
				start = false
				return unicode.ToUpper(r)
			}
			return unicode.ToLower(r)
		}, word)
	}
	return strings.Join(words, " ")
}
