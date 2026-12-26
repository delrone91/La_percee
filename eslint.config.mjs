// Repère ce qui ne sert plus et les noms inconnus. Usage : npm run verifier
import globals from 'globals';

export default [
  { ignores: ['jeu/', 'node_modules/', 'outils/carte/sorties/', 'docs/'] },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
      'no-unused-private-class-members': 'error',
      'no-useless-assignment': 'error',
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-constant-binary-expression': 'error',
      'no-import-assign': 'error',
    },
  },
  // Les règles du jeu tournent partout, même sans écran : aucun objet du navigateur, sauf dans l'ouvrier.
  { files: ['src/bataille/**', 'src/commun/**'], languageOptions: { globals: { atob: 'readonly' } } },
  { files: ['src/bataille/ouvrier.js'], languageOptions: { globals: globals.worker } },
  { files: ['src/{affichage,interface,menu,son}/**'], languageOptions: { globals: globals.browser } },
  {
    files: ['outils/**', 'modeles/**', 'tests/unitaires/**', 'tests/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  { files: ['outils/carte/carte.mjs'], languageOptions: { globals: { window: 'readonly' } } }, // il photographie la page
  {
    files: ['tests/navigateur/**'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
        APP: 'readonly',
        JEU: 'readonly',
        CARTE: 'readonly',
        D: 'readonly',
        pos: 'readonly',
      },
    },
  },
];
