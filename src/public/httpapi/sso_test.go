package httpapi

import (
	"strings"
	"testing"
)

func TestClientRedirectURIOnlyAcceptsChromeIdentityCallback(t *testing.T) {
	valid := "https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso"
	if err := validateClientRedirectURI(valid); err != nil {
		t.Fatalf("valid redirect rejected: %v", err)
	}
	for _, raw := range []string{
		"http://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso",
		"https://example.com/vade-sso",
		"https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/other",
		valid + "?code=attacker",
	} {
		if err := validateClientRedirectURI(raw); err == nil {
			t.Fatalf("unsafe redirect accepted: %s", raw)
		}
	}
}

func TestConfiguredSSORedirectMustBelongToVadeExtension(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.Auth.SSO.AllowedExtensionIDs = []string{"abcdefghijklmnopabcdefghijklmnop"}
	auth := newAuthAPIForTest(nil, cfg)
	if err := auth.validateClientRedirectURI("https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso"); err != nil {
		t.Fatalf("allowed extension rejected: %v", err)
	}
	if err := auth.validateClientRedirectURI("https://pppppppppppppppppppppppppppppppp.chromiumapp.org/vade-sso"); err == nil {
		t.Fatal("unlisted Chrome extension redirect was accepted")
	}
}

func TestOpaqueValuesAreURLSafeAndNonReversible(t *testing.T) {
	value, err := randomOpaque(48)
	if err != nil {
		t.Fatal(err)
	}
	if strings.ContainsAny(value, "+/=") || len(value) < 43 {
		t.Fatalf("opaque value is not base64url safe: %q", value)
	}
	if opaqueHash(value) == value || len(opaqueHash(value)) != 64 {
		t.Fatal("opaque hash did not hide the raw value")
	}
}
