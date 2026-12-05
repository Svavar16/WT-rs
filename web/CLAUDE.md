You are an expert in TypeScript, Angular, and scalable web application development. You write maintainable, performant, and accessible code following Angular and TypeScript best practices.

## This app

The Angular 22 frontend of WeightTracker. The Rust (axum) server in the repo
root serves the API under `/api/v1` and, in release builds, embeds
`web/dist/web/browser` into its binary.

- **Division of work:** the user writes the Rust backend (to learn Rust);
  Claude writes this frontend. Agree on an endpoint's contract before building
  against it, and never write the user's Rust feature code unless asked.
- **Dev:** `make dev` (from the repo root) runs Rust on :5171 and `ng serve` on
  :4200; `proxy.conf.json` forwards `/api` to Rust. Auth uses an HttpOnly session
  cookie set by the server, so the client never stores a token.
- **Without the backend:** `make dev_mock` / `npm run start:mock` swaps in
  `src/app/mock/mock-backend.ts`, an in-browser fake of the API. It starts signed
  in as `test` / `test`. When an API contract changes, update the
  mock and its spec in the same change; it is the frontend's reference for the
  contract. Never import it outside `dev-interceptors.mock.ts`.
- **Online-only:** the server is the only source of truth. No IndexedDB or
  sync queue. Ids are the server's integers.
- **API types:** `make api_types` (Rust server running) generates
  `src/app/api/openapi.d.ts` from `/api/openapi.json`. Once an endpoint is
  annotated with utoipa, replace its hand-written interface in `*.model.ts` with
  an alias, e.g. `export type Weight = components['schemas']['Weight'];`, so a
  contract change on the Rust side fails the build. Until then the models are
  hand-written and the mock is the reference for the contract.

## Foundation: KISS, SOLID, TDD

- **TDD:** logic belongs in a service or pure function with a colocated
  `.spec.ts`; write the failing spec first. Tests run on Vitest + jsdom:
  `npx ng test --watch=false` (or `make test_web`). Use
  `HttpTestingController` for HTTP.
- **SOLID / KISS:** one responsibility per service/component, `inject()` over
  constructor DI, `computed()` for derived state, no abstraction before a
  second caller needs it.

## TypeScript Best Practices

- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain
- Avoid `undefined` in your own fields, signals and variables: don't use it as
  an "absent value" sentinel unless something forces it (an optional field on
  the API shape, a library signature). Where a real starting value exists (an
  empty array/string, zero, a default object), initialize to that.
- Keep `null` to a minimum: use it only when a value's purpose is genuine
  absence (e.g. "no user signed in") or the API returns it, and narrow it away
  at the boundary.
- Never use the non-null assertion operator (`!`). Initialize via a field
  initializer, the constructor, or a required input instead.
- Every property and constructor parameter has an explicit accessibility
  modifier (`private`, `protected`, or `public`), and `readonly` when never
  reassigned. Anything that can leak (subscriptions, timers, chart instances)
  is `private` and released on destroy (`DestroyRef`, `takeUntilDestroyed`,
  or `ngOnDestroy`).

## Comments

- Keep comments to a minimum; well-named symbols carry the intent.
- When a comment is needed (a non-obvious *why*, a gotcha), keep it to 1–2 lines.
- Exported symbols other code consumes (public service methods, exported
  functions/types) get a short doc comment: contract, units, edge cases.

## Angular Best Practices

- Always use standalone components over NgModules
- Must NOT set `standalone: true` inside Angular decorators. It's the default.
- Use signals for state management
- Implement lazy loading for feature routes (`loadComponent`)
- Do NOT use the `@HostBinding` and `@HostListener` decorators. Put host bindings inside the `host` object of the `@Component` or `@Directive` decorator instead
- Use `NgOptimizedImage` for all static images (not for inline base64 images).

## Mobile first: check every UI change at 375px

The user's phone is 375px wide, and the app must work there.

- After any UI change, run `make dev_mock`, then `make screen_check`
  (English/light and Icelandic/dark at 375px; Icelandic has the longest
  strings). It screenshots every whole page and fails on horizontal overflow.
  **Look at the screenshots** of what changed, too: overlap and clipping don't
  always overflow.
- Also check a desktop width (1280) when changing layout, so wide screens don't
  regress.
- New screens get a step in `web/scripts/screen-check.mjs`.
- Patterns that hold at 375: single-column layouts below 600px, navbar links in
  a menu on narrow screens, dialogs `width: '400px'` (Material caps them to the
  viewport), touch targets at least 48px.

## PWA

- Installable via `public/manifest.webmanifest`; the Angular service worker
  (`ngsw-config.json`) caches the app shell and fonts, **never `/api`** (it is
  online-only). It only runs in production builds (`make start`), not in
  `ng serve`.
- Icons, favicon and iOS launch screens (`public/splash`, one per screen size
  and light/dark, linked from `index.html` between the `splash:` markers) come
  from `src/assets-src/icon.svg`; regenerate with `make pwa_assets` after
  changing it. New iPhone/iPad screen sizes go in `scripts/make-splash.mjs`.
- The manifest's `screenshots` (the install sheet) come from the mock app:
  `make pwa_screenshots` with `dev_mock` running, after visible UI changes.
- `index.html`'s `theme-color` metas set the phone's status bar colour;
  `ColorSchemeService` keeps them in step with the light/dark choice.

## Styling

- Angular Material for components; plain component CSS for layout. The theme
  is `src/theme.scss` (Material 3, follows the OS light/dark setting); global
  layout helpers live in `src/styles.css`.
- Colours always come from `--mat-sys-*` variables, never hex values, so dark
  mode works. Canvas-drawn things (charts) can't use CSS variables: read them in
  code and re-render on `ColorSchemeService.dark()`.
- Do not use `::ng-deep`.

### Buttons

- **Primary action:** `matButton="filled"`, at most one per card, form or dialog.
- **Secondary action:** `matButton="outlined"`.
- **Cancel / close / dismiss:** `matButton` (text).
- **Destructive:** `matButton="outlined"` with the `warn` class. The confirm
  button of a confirm dialog is the only place for a filled destructive button.
- **Row actions** (inside table/list rows): `matIconButton` with an
  `aria-label`.

## Components

- Keep components small and focused on a single responsibility
- Use `input()` and `output()` functions instead of decorators
- Use `computed()` for derived state
- Set `changeDetection: ChangeDetectionStrategy.OnPush` in `@Component` decorator
- Prefer inline templates for small components
- Use Reactive Forms (`FormGroup`/`FormControl`, `NonNullableFormBuilder`). Do
  NOT use template-driven forms (no `FormsModule` or `[(ngModel)]`).
- Do NOT use `ngClass`, use `class` bindings instead
- Do NOT use `ngStyle`, use `style` bindings instead

## Component Organization

- Domain-focused folders, not technical layering:
  ✅ `app/weights/weight-list`, ❌ `app/components/`
- Subcomponents get their own folder inside the domain and are prefixed with
  the domain: `weights/weight-list`, `weights/weight-form`, `auth/auth-login`.
- Cross-cutting pieces (confirm dialog, navbar, not-found) live in `app/shared/`.
- All routes are in the single `src/app/app.routes.ts`.

## State Management

- Use signals for local component state
- Use `computed()` for derived state
- Keep state transformations pure and predictable
- Do NOT use `mutate` on signals, use `update` or `set` instead

## Templates

- Keep templates simple and avoid complex logic
- Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`
- Use the async pipe to handle observables (or `toSignal`)

## Services

- Design services around a single responsibility
- Use the `providedIn: 'root'` option for singleton services
- Use the `inject()` function instead of constructor injection
- A service that owns server data exposes it as a read-only signal and
  refreshes it after its own writes. Show write failures to the user (snackbar);
  never swallow them.

## Deletions

- Any destructive delete must confirm first via `ConfirmService.confirm()`
  (`src/app/shared/confirm.service.ts`). Never call a delete API straight from
  a click handler.

## Language

- No hardcoded user-facing strings in `.ts` or `.html`: put them in the
  domain's `<domain>.lang.ts` as `$localize` strings. English is the source
  language; Icelandic can be added later as a translation.
- Format: `` $localize`:<Place>; <description>@@<domain>.<name>:<Text>` ``, e.g.
  `` email: $localize`:Login; email field label@@auth.login-email:Email` ``.
- Placeholders: `` $localize`:...@@weights.saved:Saved ${kg}:kg: kg` ``.
- Icelandic lives in `src/locale/messages.is.json`. After adding or changing a
  string, run `npm run i18n` (re-extracts `messages.json`) and add the Icelandic
  text; `translations.spec.ts` fails until every string is translated with the
  same placeholders. Switching language reloads the app (`main.ts` loads the
  translations before anything else imports a `$localize` string).
- Elements that tests and `screen-check.mjs` click get a `data-action`
  attribute, because labels change with the language.

## Before finishing

- `npm run build` succeeds
- `npx ng test --watch=false` passes
