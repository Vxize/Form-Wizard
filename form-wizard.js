/*!
 * FormWizard v1.0.0
 * A dependency-free, configuration-driven multi-step form wizard engine.
 *
 * Usage (browser global):
 *   <script src="form-wizard.js"></script>
 *   const wizard = new FormWizard({ form: 'form', steps: [...] });
 *
 * Also supports CommonJS (module.exports) and AMD (define).
 * Exposes two globals when loaded via a plain script tag:
 *   - FormWizard : the wizard class
 *   - wizardDom  : small DOM helper utilities
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var lib = factory();
    root.FormWizard = lib.FormWizard;
    root.wizardDom = lib.dom;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* =========================================================
   * DOM helper utilities (exported as `wizardDom`)
   * Strings are treated as element IDs; HTMLElements pass through.
   * Use dom.$(selector, false) for a CSS querySelector lookup.
   * ========================================================= */
  var resolve = function (el) {
    return typeof el === 'string' ? document.getElementById(el) : el;
  };

  var dom = {
    $: function (selector, byId) {
      return (byId === undefined ? true : byId)
        ? document.getElementById(selector)
        : document.querySelector(selector);
    },
    $$: function (selector) {
      return Array.prototype.slice.call(document.querySelectorAll(selector));
    },
    value: function (el) {
      var n = resolve(el);
      return n ? n.value : '';
    },
    checked: function (el) {
      var n = resolve(el);
      return n ? !!n.checked : false;
    },
    // Value of the checked radio in a group: radioValue('plan')
    radioValue: function (name) {
      var n = document.querySelector('input[name="' + name + '"]:checked');
      return n ? n.value : '';
    },
    // Values of all checked boxes in a group: checkedValue('toppings') -> ['a','b']
    checkedValue: function (name) {
      return dom.$$('input[name="' + name + '"]:checked').map(function (c) {
        return c.value;
      });
    },
    disable: function (el) {
      var n = resolve(el);
      if (n) n.disabled = true;
    },
    enable: function (el) {
      var n = resolve(el);
      if (n) n.disabled = false;
    },
    addClass: function (el) {
      var n = resolve(el);
      if (n) n.classList.add.apply(n.classList, Array.prototype.slice.call(arguments, 1));
    },
    removeClass: function (el) {
      var n = resolve(el);
      if (n) n.classList.remove.apply(n.classList, Array.prototype.slice.call(arguments, 1));
    },
    hide: function (el, hiddenClass) {
      var n = resolve(el);
      if (n) n.classList.add(hiddenClass || 'hidden');
    },
    show: function (el, hiddenClass) {
      var n = resolve(el);
      if (n) n.classList.remove(hiddenClass || 'hidden');
    },
    content: function (el, content, html) {
      var n = resolve(el);
      if (!n) return;
      if (html) n.innerHTML = content === undefined ? '' : content;
      else n.textContent = content === undefined ? '' : content;
    }
  };

  /* =========================================================
   * Defaults
   * ========================================================= */
  var DEFAULTS = {
    // Form element (ID or HTMLElement). Used for getData() and so that
    // pressing Enter inside an input advances the wizard.
    form: 'form',

    // Step definitions: [{ id, validate?, shouldSkip?, onLoad? }]
    steps: [],

    // Class toggled to show/hide steps, buttons, spinner and error box.
    hiddenClass: 'hidden',

    // Classes toggled on the Next button while loading.
    loadingClasses: ['opacity-75', 'cursor-not-allowed'],

    // Element IDs (or HTMLElements) of the wizard chrome.
    // Every selector is optional: missing elements are simply skipped.
    selectors: {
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

    // All user-facing strings, override per project / locale.
    labels: {
      start: 'Start',
      previous: 'Previous',
      next: 'Next',
      submit: 'Submit',
      processing: 'Processing...',
      submitting: 'Submitting...',
      invalidStep: 'Please correct this step before continuing.',
      unexpectedError: 'Something went wrong. Please try again.'
    },

    // Development helper: remember the current step across page reloads.
    //   false        — off (default, production behavior)
    //   'hash'       — step index in the URL hash, e.g. index.html#step=2
    //   'localStorage' — remembered across tabs/restarts for this origin
    //   'sessionStorage' — remembered for this tab only
    // NOTE: 'hash' and 'localStorage' are shared by every wizard on the same
    // URL/origin. Give each wizard a unique `persistKey` when you have several.
    persist: false,
    persistKey: 'formWizardStep',

    // Force a starting step (0-based index, 1-based number, or step id string).
    // Takes precedence over `persist`. Ignores shouldSkip — for development use.
    startAt: null,

    // Hooks
    onSubmit: null,     // async (data, wizard) => {} — runs after the last step validates
    onStepChange: null, // (newIndex, prevIndex, wizard) => {}
    onError: null       // (message, wizard) => {}
  };

  /** Simple deep-merge for plain option objects (arrays are replaced). */
  function mergeOptions(base, override) {
    var out = {};
    var key;
    for (key in base) out[key] = base[key];
    for (key in (override || {})) {
      var b = base[key];
      var o = override[key];
      var bothPlainObjects =
        b && o &&
        typeof b === 'object' && typeof o === 'object' &&
        !Array.isArray(b) && !Array.isArray(o);
      out[key] = bothPlainObjects ? mergeOptions(b, o) : o;
    }
    return out;
  }

  /* =========================================================
   * FormWizard
   *
   * Step contract:
   *   id         string | HTMLElement  step container (required)
   *   validate   async (data, wizard) => falsy | errorMessage | true
   *              return a falsy value to pass, a string to block
   *              navigation and show it as the error, or `true` to
   *              block with the generic labels.invalidStep message
   *   shouldSkip (wizard) => boolean   skipped (both directions) when true
   *   onLoad     async (wizard) => {}  runs every time the step becomes visible
   * ========================================================= */
  function FormWizard(options) {
    options = options || {};
    if (!Array.isArray(options.steps) || options.steps.length === 0) {
      throw new Error('FormWizard: `steps` must be a non-empty array.');
    }

    this.options = mergeOptions(DEFAULTS, options);
    this.steps = this.options.steps;

    this._currentIndex = 0;
    this._loading = false;
    this._activeStepId = null;
    this._events = {};

    var self = this;
    this._onNextClick = function () { self.next(); };
    this._onPrevClick = function () { self.prev(); };
    this._onFormSubmit = function (e) { e.preventDefault(); self.next(); };

    this._bind();
    dom.content(this._el('totalStepsDisplay'), this.totalSteps);

    // Dev convenience: jump to a forced or previously persisted step so a
    // page refresh keeps you where you were (see README "Development Tips").
    var startIndex = this._resolveIndex(this.options.startAt);
    if (startIndex === -1) startIndex = this._loadPersistedIndex();
    if (startIndex > 0) {
      this._currentIndex = startIndex;
      // Persist immediately so `startAt` also seeds hash/storage.
      this._persistIndex(startIndex);
    }

    this.updateUI();
  }

  /* ---------- getters ---------- */
  Object.defineProperties(FormWizard.prototype, {
    currentIndex: { get: function () { return this._currentIndex; } },
    currentStep:  { get: function () { return this.steps[this._currentIndex]; } },
    totalSteps:   { get: function () { return this.steps.length; } },
    isFirstStep:  { get: function () { return this._currentIndex === 0; } },
    isLastStep:   { get: function () { return this._currentIndex === this.totalSteps - 1; } },
    isLoading:    { get: function () { return this._loading; } }
  });

  /* ---------- events ---------- */
  FormWizard.prototype.on = function (event, handler) {
    if (!this._events[event]) this._events[event] = [];
    this._events[event].push(handler);
    return this;
  };

  FormWizard.prototype.off = function (event, handler) {
    var list = this._events[event];
    if (list) {
      this._events[event] = list.filter(function (h) { return h !== handler; });
    }
    return this;
  };

  FormWizard.prototype._emit = function (event) {
    var args = Array.prototype.slice.call(arguments, 1);
    (this._events[event] || []).forEach(function (h) { h.apply(null, args); });
  };

  /* ---------- navigation ---------- */

  /** Validate the current step and advance (or submit on the last step). */
  FormWizard.prototype.next = async function () {
    if (this._loading) return;
    this.hideError();
    this.setLoading(true);

    try {
      var step = this.currentStep;

      if (step && typeof step.validate === 'function') {
        var error = await step.validate(this.getData(), this);
        if (error) {
          this.showError(error === true ? this.options.labels.invalidStep : String(error));
          return;
        }
      }

      var nextIndex = this._findNextIndex();

      // Last step — or every remaining step is skipped: finish.
      if (this.isLastStep || nextIndex === -1) {
        var data = this.getData();
        if (typeof this.options.onSubmit === 'function') {
          await this.options.onSubmit(data, this);
        }
        this._emit('finish', data);
        return;
      }

      await this._goTo(nextIndex);
    } catch (err) {
      console.error('[FormWizard]', err);
      this.showError(this.options.labels.unexpectedError);
      this._emit('error', err);
    } finally {
      this.setLoading(false);
    }
  };

  /** Go back to the previous non-skipped step. */
  FormWizard.prototype.prev = function () {
    if (this._loading) return;
    this.hideError();
    var prevIndex = this._findPrevIndex();
    if (prevIndex !== -1) this._goTo(prevIndex);
  };

  /** Jump directly to a step index (no validation, ignores shouldSkip). */
  FormWizard.prototype.goTo = function (index) {
    if (this._loading || index < 0 || index >= this.totalSteps) return Promise.resolve();
    this.hideError();
    return this._goTo(index);
  };

  /** Back to the first step; re-runs onLoad hooks on the way in. */
  FormWizard.prototype.reset = async function () {
    this._currentIndex = 0;
    this._activeStepId = null;
    this.hideError();
    await this.updateUI();
  };

  FormWizard.prototype._goTo = async function (index) {
    var prevIndex = this._currentIndex;
    this._currentIndex = index;
    this._persistIndex(index);
    await this.updateUI();
    this._emit('stepchange', index, prevIndex);
    if (typeof this.options.onStepChange === 'function') {
      this.options.onStepChange(index, prevIndex, this);
    }
  };

  FormWizard.prototype._isSkipped = function (index) {
    var step = this.steps[index];
    return !!(step && typeof step.shouldSkip === 'function' && step.shouldSkip(this));
  };

  FormWizard.prototype._findNextIndex = function () {
    var i = this._currentIndex + 1;
    while (i < this.totalSteps && this._isSkipped(i)) i++;
    return i < this.totalSteps ? i : -1;
  };

  FormWizard.prototype._findPrevIndex = function () {
    var i = this._currentIndex - 1;
    while (i >= 0 && this._isSkipped(i)) i--;
    return i;
  };

  /* ---------- data ---------- */

  /** Collect all named form fields into a plain object. */
  FormWizard.prototype.getData = function () {
    var form = resolve(this.options.form);
    var data = {};
    if (!form) return data;
    new FormData(form).forEach(function (v, k) { data[k] = v; });
    return data;
  };

  /* ---------- UI ---------- */

  /** Re-render progress, step visibility (firing onLoad) and buttons. */
  FormWizard.prototype.updateUI = async function () {
    var hiddenClass = this.options.hiddenClass;

    var bar = this._el('progressBar');
    if (bar) {
      bar.style.width = ((this._currentIndex + 1) / this.totalSteps) * 100 + '%';
    }
    dom.content(this._el('currentStepDisplay'), this._currentIndex + 1);

    for (var i = 0; i < this.steps.length; i++) {
      var step = this.steps[i];
      var node = resolve(step.id);
      if (!node) continue;

      if (i === this._currentIndex) {
        dom.show(node, hiddenClass);
        // Fire onLoad once per activation, not on every re-render.
        if (this._activeStepId !== step.id) {
          this._activeStepId = step.id;
          if (typeof step.onLoad === 'function') await step.onLoad(this);
        }
      } else {
        dom.hide(node, hiddenClass);
      }
    }

    this._renderButtons();
  };

  /** Toggle the loading state of the Next button and spinner. */
  FormWizard.prototype.setLoading = function (isLoading) {
    this._loading = isLoading;

    var nextBtn = this._el('nextButton');
    if (nextBtn) {
      nextBtn.disabled = isLoading;
      var self = this;
      this.options.loadingClasses.forEach(function (c) {
        nextBtn.classList.toggle(c, isLoading);
      });
    }

    var spinner = this._el('spinner');
    if (spinner) {
      if (isLoading) dom.show(spinner, this.options.hiddenClass);
      else dom.hide(spinner, this.options.hiddenClass);
    }

    if (isLoading) {
      dom.content(
        this._el('nextButtonText'),
        this.isLastStep ? this.options.labels.submitting : this.options.labels.processing
      );
    } else {
      this._renderButtons(); // restore the correct label
    }
  };

  FormWizard.prototype.showError = function (msg) {
    var el = this._el('errorMessage');
    if (!el) return;
    dom.content(el, msg);
    dom.show(el, this.options.hiddenClass);
    if (typeof this.options.onError === 'function') this.options.onError(msg, this);
  };

  FormWizard.prototype.hideError = function () {
    var el = this._el('errorMessage');
    if (!el) return;
    dom.hide(el, this.options.hiddenClass);
    dom.content(el, '');
  };

  /* ---------- internals ---------- */

  /** Accepts a 0-based index, a 1-based step number, or a step id string. */
  FormWizard.prototype._resolveIndex = function (startAt) {
    if (startAt === null || startAt === undefined) return -1;

    if (typeof startAt === 'number') {
      var idx = startAt >= 1 && startAt <= this.totalSteps ? startAt - 1 : startAt;
      return (idx >= 0 && idx < this.totalSteps) ? idx : -1;
    }
    if (typeof startAt === 'string') {
      for (var i = 0; i < this.steps.length; i++) {
        if (this.steps[i].id === startAt) return i;
      }
    }
    return -1;
  };

  FormWizard.prototype._persistIndex = function (index) {
    var mode = this.options.persist;
    var key = this.options.persistKey;
    try {
      if (mode === 'hash') {
        var hash = key + '=' + index;
        if (typeof history !== 'undefined' && history.replaceState) {
          history.replaceState(null, '', '#' + hash);
        } else {
          location.hash = hash;
        }
      } else if (mode === 'localStorage' || mode === 'sessionStorage') {
        var store = mode === 'localStorage' ? localStorage : sessionStorage;
        if (store) store.setItem(key, String(index));
      }
    } catch (e) { /* storage blocked (private mode, file://) — ignore */ }
  };

  FormWizard.prototype._loadPersistedIndex = function () {
    var mode = this.options.persist;
    var key = this.options.persistKey;
    try {
      if (mode === 'hash' && typeof location !== 'undefined') {
        var m = location.hash.match(new RegExp('(?:^|[#&])' + key + '=(\\d+)'));
        if (!m) return -1;
        var i = parseInt(m[1], 10);
        return (i >= 0 && i < this.totalSteps) ? i : -1;
      }
      if (mode === 'localStorage' || mode === 'sessionStorage') {
        var store = mode === 'localStorage' ? localStorage : sessionStorage;
        if (!store) return -1;
        var raw = store.getItem(key);
        if (raw === null || raw === undefined) return -1;
        var j = parseInt(raw, 10);
        return (j >= 0 && j < this.totalSteps) ? j : -1;
      }
    } catch (e) { /* ignore */ }
    return -1;
  };

  FormWizard.prototype._el = function (selectorKey) {
    return resolve(this.options.selectors[selectorKey]);
  };

  FormWizard.prototype._renderButtons = function () {
    var prev = this._el('prevButton');
    if (prev) {
      // Hidden when there is no reachable previous step (not just on index 0).
      if (this._findPrevIndex() === -1) dom.hide(prev, this.options.hiddenClass);
      else dom.show(prev, this.options.hiddenClass);
    }
    dom.content(this._el('prevButtonText'), this.options.labels.previous);

    var text;
    if (this.isFirstStep) text = this.options.labels.start;
    else if (this.isLastStep) text = this.options.labels.submit;
    else text = this.options.labels.next;
    dom.content(this._el('nextButtonText'), text);
  };

  FormWizard.prototype._bind = function () {
    var next = this._el('nextButton');
    var prev = this._el('prevButton');
    var form = resolve(this.options.form);

    if (next) next.addEventListener('click', this._onNextClick);
    if (prev) prev.addEventListener('click', this._onPrevClick);
    if (form) form.addEventListener('submit', this._onFormSubmit);
  };

  /** Remove all event listeners registered by the wizard. */
  FormWizard.prototype.destroy = function () {
    var next = this._el('nextButton');
    var prev = this._el('prevButton');
    var form = resolve(this.options.form);

    if (next) next.removeEventListener('click', this._onNextClick);
    if (prev) prev.removeEventListener('click', this._onPrevClick);
    if (form) form.removeEventListener('submit', this._onFormSubmit);
    this._events = {};
  };

  return { FormWizard: FormWizard, dom: dom };
});
