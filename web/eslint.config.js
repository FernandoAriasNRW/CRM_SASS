// @ts-check
const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

/**
 * Línea base de lint.
 *
 * El proyecto arrancó sin linter, así que activarlo en modo estricto produce
 * ~270 fallos de golpe y bloquearía el CI desde el primer día. La estrategia es:
 *
 *   - `error`  para lo que indica un defecto real o rompe una convención
 *              que ya se respeta en casi todo el código.
 *   - `warn`   para la deuda heredada, que se mide y se va reduciendo por fases.
 *
 * Las reglas marcadas como deuda se escalan a `error` cuando su contador llega
 * a cero. Las de accesibilidad (a11y) se escalan al cerrar la fase de a11y;
 * son 64 avisos y representan el grueso del trabajo pendiente de WCAG.
 */
module.exports = tseslint.config(
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],

      // ── Deuda heredada: TypeScript ──────────────────────────────────────
      '@typescript-eslint/no-explicit-any': 'warn',        // 84
      '@typescript-eslint/no-unused-vars': 'warn',         // 41
      '@typescript-eslint/no-empty-function': 'warn',      // 20
      '@typescript-eslint/no-inferrable-types': 'warn',    //  8
      '@typescript-eslint/array-type': 'warn',             //  1

      // ── Deuda heredada: convenciones Angular ────────────────────────────
      // 14 componentes usan un selector sin prefijo `app`.
      '@angular-eslint/component-selector': 'warn',
      '@angular-eslint/prefer-inject': 'warn',             //  5
      '@angular-eslint/no-output-native': 'warn',          //  3
      '@angular-eslint/no-output-on-prefix': 'warn',       //  2
      '@angular-eslint/use-lifecycle-interface': 'warn',   //  1
      '@angular-eslint/no-empty-lifecycle-method': 'warn', //  1
    },
  },
  {
    files: ['**/*.html'],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
    rules: {
      // ── Deuda heredada: plantillas ──────────────────────────────────────
      '@angular-eslint/template/prefer-control-flow': 'warn',        // 33

      // ── Español e inglés ────────────────────────────────────────────────
      // Un texto sin marcar no entra en el catálogo: sale en español en la versión inglesa y ni
      // la extracción ni la compilación lo notan.
      '@angular-eslint/template/i18n': [
        'error',
        {
          checkId: false,
          checkText: true,
          checkAttributes: true,
          boundTextAllowedPattern: 'h', // «3h»: la abreviatura es la misma en los dos.
          ignoreTags: ['kbd'],
          // Lo que no lee nadie: valores de una lista, identificadores y dibujo.
          ignoreAttributes: [
            'variant', 'size', 'data-testid', 'entityType', 'targetType', 'entity', 'kind', 'form', 'accept',
            'aria-labelledby', 'aria-controls', 'aria-autocomplete', 'aria-live', 'aria-haspopup',
            'rel', 'd', 'stroke-linejoin', 'stroke-linecap', 'orient', 'marker-end',
            'preload', 'loading', 'inputmode', 'content',
          ],
        },
      ],

      // ── Accesibilidad: 64 avisos, el grueso del trabajo WCAG ────────────
      '@angular-eslint/template/click-events-have-key-events': 'warn', // 23
      '@angular-eslint/template/interactive-supports-focus': 'warn',   // 23
      '@angular-eslint/template/label-has-associated-control': 'warn', // 18
    },
  },
  {
    // La página que envuelve la aplicación no pasa por el catálogo, y las plantillas de las pruebas
    // no las ve nadie.
    files: ['src/index.html', '**/*.spec.ts/**'],
    rules: { '@angular-eslint/template/i18n': 'off' },
  },
);
