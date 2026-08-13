package oidc

import (
	"crypto/ecdsa"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v4"
)

func appleClientSecret(teamID, clientID, keyID, rawPrivateKey string, now time.Time) (string, error) {
	key, err := parseApplePrivateKey(rawPrivateKey)
	if err != nil {
		return "", err
	}
	claims := jwt.RegisteredClaims{
		Issuer: teamID, Subject: clientID, Audience: jwt.ClaimStrings{"https://appleid.apple.com"},
		IssuedAt: jwt.NewNumericDate(now.UTC()), ExpiresAt: jwt.NewNumericDate(now.UTC().Add(5 * time.Minute)),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodES256, claims)
	token.Header["kid"] = keyID
	return token.SignedString(key)
}

func parseApplePrivateKey(raw string) (*ecdsa.PrivateKey, error) {
	raw = strings.ReplaceAll(strings.TrimSpace(raw), `\n`, "\n")
	block, _ := pem.Decode([]byte(raw))
	if block == nil {
		return nil, errors.New("invalid Apple private key")
	}
	if parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
		if key, ok := parsed.(*ecdsa.PrivateKey); ok && key.Curve.Params().Name == "P-256" {
			return key, nil
		}
	}
	if key, err := x509.ParseECPrivateKey(block.Bytes); err == nil && key.Curve.Params().Name == "P-256" {
		return key, nil
	}
	return nil, errors.New("apple private key must be a P-256 EC key")
}
