package core

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
)

type Money int64

var moneyPattern = regexp.MustCompile(`^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$`)

func (m *Money) UnmarshalJSON(data []byte) error {
	value := string(bytes.TrimSpace(data))
	if !moneyPattern.MatchString(value) {
		return errors.New("price must be a non-negative decimal with at most two fractional digits")
	}
	parts := bytes.Split([]byte(value), []byte{'.'})
	roubles, err := strconv.ParseInt(string(parts[0]), 10, 64)
	if err != nil || roubles > 100000000000 {
		return errors.New("price is out of range")
	}
	kopecks := int64(0)
	if len(parts) == 2 {
		fraction := string(parts[1])
		if len(fraction) == 1 {
			fraction += "0"
		}
		kopecks, _ = strconv.ParseInt(fraction, 10, 64)
	}
	*m = Money(roubles*100 + kopecks)
	return nil
}

func (m Money) MarshalJSON() ([]byte, error) {
	return []byte(fmt.Sprintf("%d.%02d", int64(m)/100, int64(m)%100)), nil
}

func (m Money) Cents() int64 { return int64(m) }

func ValidOrderTransition(from, to string) bool {
	switch from {
	case "created":
		return to == "in_progress" || to == "cancelled"
	case "in_progress":
		return to == "completed" || to == "cancelled"
	default:
		return false
	}
}

func Price(works, parts []Line) (Money, Money, Money) {
	var workTotal, partTotal Money
	for _, line := range works {
		workTotal += Money(line.Quantity) * line.UnitPrice
	}
	for _, line := range parts {
		partTotal += Money(line.Quantity) * line.UnitPrice
	}
	return workTotal, partTotal, workTotal + partTotal
}

type Line struct {
	Quantity  int   `json:"quantity"`
	UnitPrice Money `json:"unitPrice"`
}

func DecodeStrict(data []byte, target any) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	return decoder.Decode(target)
}
