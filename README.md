# FormWizard — Reusable Multi-Step Form Wizard

A dependency-free, configuration-driven engine for multi-step forms.
Works with a plain `<script>` tag (exposes `FormWizard` + `wizardDom` globals),
CommonJS, or AMD. Styling stays 100% yours — the engine only toggles a
hidden class, a loading state, and button labels.

## Files

- [form-wizard.js](form-wizard.js) — the reusable library (copy this into any project)
- [index.html](index.html) — a demo registration wizard built on the library
- CDN: `<script src="https://cdn.jsdelivr.net/gh/Vxize/Form-Wizard/form-wizard.min.js"></script>`

## Quick Start

```html
<!-- 1. Markup: one div per step, plus the wizard chrome -->
<form id="form" onsubmit="event.preventDefault();">
  <div id="step-1">...</div>
  <div id="step-2" class="hidden">...</div>
  <div id="step-3" class="hidden">...</div>

  <div id="error-message" class="hidden"></div>
  <button type="button" id="btn-prev" class="hidden">
    <span id="btn-prev-text">Previous</span>
  </button>
  <button type="button" id="btn-next">
    <span id="btn-next-text">Start</span>
    <svg id="btn-spinner" class="hidden">...</svg>
  </button>
</form>
<div id="progress-bar"></div>
<span id="current-step-display"></span> / <span id="total-steps-display"></span>

<!-- 2. Library + configuration -->
<script src="form-wizard.js"></script>
<script>
  const wizard = new FormWizard({
    steps: [
      { id: 'step-1' },
      { id: 'step-2' },
      { id: 'step-3' }
    ]
  });
</script>
```

> **Note:** `event.preventDefault()` on the form's `onsubmit` is still required if your
> markup uses it (the demo does); the wizard's own submit listener also prevents default
> and treats Enter inside an input as "Next".

## Step Definition

Each entry in `steps` describes one screen:

| Property    | Type                                    | Description |
|-------------|-----------------------------------------|-------------|
| `id`        | `string \| HTMLElement`                  | Step container. Required. |
| `validate`  | `async (data, wizard) => falsy \| string \| true` | Runs when clicking **Next**. Return a falsy value to pass, a **string** to block navigation and show it as the error, or **`true`** to block with the generic `labels.invalidStep` message. `data` is the current form data (`wizard.getData()`). |
| `shouldSkip` | `(wizard) => boolean`                  | When `true`, this step is skipped in **both** directions. Re-evaluated on every navigation, so it can depend on live form state. |
| `onLoad`    | `async (wizard) => {}`                  | Runs each time the step becomes visible (once per activation — it does *not* re-fire when the loading state toggles). Ideal for fetching select options or filling a summary. |

## Constructor Options

```js
new FormWizard({
  form: 'form',               // form element or ID (used for getData() + Enter-key submit)
  steps: [],                  // required, non-empty
  hiddenClass: 'hidden',      // class toggled on steps/buttons/spinner/error
  loadingClasses: ['opacity-75', 'cursor-not-allowed'],
  selectors: {                // all optional — missing elements are skipped
    prevButton: 'btn-prev',
    prevButtonText: 'btn-prev-text',
    nextButton: 'btn-next',
    nextButtonText: 'btn-next-text',
    spinner: 'btn-spinner',
    errorMessage: 'error-message',
    progressBar: 'progress-bar',
    currentStepDisplay: 'current-step-display',
    totalStepsDisplay: 'total-steps-display'
  },
  labels: {                   // every user-facing string (i18n-friendly)
    previous: 'Previous',
    start: 'Start',
    next: 'Next',
    submit: 'Submit',
    processing: 'Processing...',
    submitting: 'Submitting...',
    invalidStep: 'Please correct this step before continuing.',
    unexpectedError: 'Something went wrong. Please try again.'
  },
  onSubmit: async (data, wizard) => {},  // after the final step validates
  onStepChange: (newIndex, prevIndex, wizard) => {},
  onError: (message, wizard) => {},      // called whenever showError fires

  // Development helpers (see "Development Tips" below)
  persist: false,          // false | 'hash' | 'localStorage' | 'sessionStorage'
  persistKey: 'formWizardStep',
  startAt: null            // 0-based index | 1-based number | step id string
})
```

If **all** steps after the current one are skipped (or the current step is the
last one), a successful validation triggers `onSubmit` + the `finish` event.

## API

| Method / Property | Description |
|-------------------|-------------|
| `next()`          | Validate current step, then advance or submit. |
| `prev()`          | Go back to the previous non-skipped step. |
| `goTo(index)`     | Jump directly to a step (no validation, ignores `shouldSkip`). |
| `reset()`         | Back to step 0, re-running `onLoad` hooks. |
| `updateUI()`      | Re-render progress, step visibility and buttons. |
| `setLoading(bool)`| Toggle spinner, disable Next, swap label. |
| `showError(msg)` / `hideError()` | Error box control. |
| `getData()`       | All named form fields as a plain object. |
| `on(event, fn)` / `off(event, fn)` | Events: `stepchange`, `finish`, `error`. |
| `destroy()`       | Remove all listeners registered by the wizard. |
| `currentIndex`, `currentStep`, `totalSteps`, `isFirstStep`, `isLastStep`, `isLoading` | Read-only state. |

## DOM Helpers (`wizardDom`)

The same utilities the demo uses, exported for convenience. Strings are treated
as **element IDs** (use `dom.$(selector, false)` for a CSS querySelector);
`HTMLElements` pass through untouched.

```js
const { $, $$, value, checked, radioValue, checkedValue,
        disable, enable, addClass, removeClass,
        hide, show, content } = wizardDom;

value('email');                    // input value by ID
radioValue('plan');                // value of the checked radio in a group ('' if none)
checkedValue('toppings');          // array of values of all checked boxes in a group
hide('step-2');                    // add 'hidden' class
show('success-view');
content('summary-email', 'a@b.c'); // textContent
content('box', '<b>hi</b>', true); // innerHTML
```

## Common Recipes

**Conditionally skip a step**
```js
{ id: 'step-2', shouldSkip: () => checked('skip-confirmation') }
```

**Async validation (e.g. check with an API)**
```js
{
  id: 'step-1',
  validate: async () => {
    const res = await fetch('/api/check-email?e=' + encodeURIComponent(value('email')));
    if (!res.ok) return 'This email is already taken.';
    return false;
  }
}
```

**Load data when a step appears**
```js
{
  id: 'step-3',
  onLoad: async () => { /* fetch + fill a <select> */ }
}
```

**Submit and show a success screen**
```js
new FormWizard({
  steps: [ /* ... */ ],
  onSubmit: async (data, wizard) => {
    await fetch('/api/register', { method: 'POST', body: JSON.stringify(data) });
    wizardDom.hide('form');
    wizardDom.show('success-view');
  }
});
```

## Development Tips

Tired of the wizard resetting to step 1 on every refresh? Two built-in options fix that.

**Persist the current step across reloads** (used in [index.html](index.html)):

```js
const wizard = new FormWizard({
  steps: [/* ... */],
  persist: 'hash'   // step index is mirrored into the URL: index.html#formWizardStep=2
});
```

| `persist` value    | Behavior |
|--------------------|----------|
| `false` (default)  | Off — always starts at step 1. Use for production. |
| `'hash'`           | Step index in the URL hash. Survives refresh; shareable/bookmarkable. |
| `'sessionStorage'` | Remembered per tab, even after refresh. |
| `'localStorage'`   | Remembered across tabs and browser restarts for this origin. |

**Jump straight to a step** while working on it (ignores `shouldSkip`):

```js
const wizard = new FormWizard({
  steps: [/* ... */],
  startAt: 'step-3'   // step id, 0-based index, or 1-based number all work
});
```

`startAt` takes precedence over `persist`. If you combine both, the forced step
is written to the hash/storage immediately, so subsequent refreshes stay there.
Use distinct `persistKey` values when several wizards share the same page.

## Differences from the original inline script

- `onLoad` now fires **once per step activation** — previously it re-ran every
  time the loading spinner toggled (because `setLoading(false)` re-rendered the UI).
- If every remaining step is skipped, the wizard now **submits** instead of
  silently dead-ending on the current step.
- Enter key inside the form advances the wizard (submit is always prevented).
- All strings are centralized under `labels` for easy localization.
