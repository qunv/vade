package app

import "testing"

func TestDeriveLocalTopicLabelPrefersSubjectPhrasesOverHeadlineScaffolding(t *testing.T) {
	tests := []struct {
		name    string
		title   string
		summary string
		want    string
	}{
		{
			name:    "market noun phrase",
			title:   "Secret outperformer: Dispelling the 'myths' about an unloved stock market",
			summary: "European markets fly under the radar when compared with larger and more liquid U.S. markets.",
			want:    "stock market",
		},
		{
			name:    "geopolitical subject",
			title:   "Iran rebuffs Trump's claim over Strait of Hormuz amid report of another ship being struck",
			summary: "Iran's deputy foreign minister says Hormuz will remain Iranian.",
			want:    "Strait of Hormuz",
		},
		{
			name:    "attack subject",
			title:   "Russia says at least seven killed in largest Ukrainian attack of 2026",
			summary: "Moscow also launched deadly strikes against Ukraine overnight.",
			want:    "Ukrainian attack",
		},
		{
			name:    "regulatory subject",
			title:   "SEC Establishes Financial Reporting and Accounting Unit in Enforcement Division",
			summary: "The Securities and Exchange Commission today announced a new specialized unit.",
			want:    "Financial Reporting",
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := deriveLocalTopicLabel(tc.title, tc.summary); got != tc.want {
				t.Fatalf("deriveLocalTopicLabel()=%q want=%q", got, tc.want)
			}
		})
	}
}
