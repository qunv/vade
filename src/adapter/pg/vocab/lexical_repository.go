package vocab

import vocabrepo "vade.dev/core/vocab/repo"

var _ vocabrepo.LexicalRepository = (*Repository)(nil)
