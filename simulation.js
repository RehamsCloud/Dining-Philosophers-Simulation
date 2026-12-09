/**
 * simulation.js  (الإصدار 2)
 * ---------------------------------------------------------------
 * محرك محاكاة مشكلة الفلاسفة المتعشّين (Dining Philosophers)
 * الطالبة الثانية: منطق المحاكاة (Simulation Logic)
 *
 * - لا يعتمد على DOM، ويعمل في المتصفح وفي Node.js.
 * - المحاكاة "خطوة بخطوة": كل استدعاء لـ step() = وحدة زمنية واحدة،
 *   وكل فيلسوف ينفذ إجراءً واحدًا على الأكثر في الخطوة.
 * - طريقة المنع المعتمدة: Resource Ordering (حجز الشوكة ذات الرقم الأصغر أولًا).
 * - الرسائل ثنائية اللغة (en / ar) وتتبدل بحسب setLanguage().
 *
 * التوافق مع الواجهة (HTML/CSS):
 *   - الفلاسفة P1..P5 والشوكات F1..F5 (الأرقام الداخلية 0..4، والأسماء الظاهرة label).
 *   - F1 بين P1 و P2 ... و F5 بين P5 و P1.
 *   - data-state للفيلسوف: thinking | hungry | eating
 *   - data-state للشوكة:   available | held
 *   - قيم السيناريو: circular-wait | resource-ordering
 *
 * الاستخدام في المتصفح:
 *   <script src="simulation.js"></script>
 *   const sim = new DiningPhilosophers.DiningSimulation({ scenario: 'circular-wait', language: 'en' });
 *   const snap = sim.step();
 *
 * الاختبار في Node.js:
 *   node simulation.js
 * ---------------------------------------------------------------
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DiningPhilosophers = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* =============================================================
   * 1) الثوابت
   * ============================================================= */
  const NUM = 5;

  const STATES = Object.freeze({
    THINKING: 'thinking', // يفكر ولا يحتاج الشوكات
    HUNGRY: 'hungry',     // جائع ويحاول الحصول على الشوكتين
    EATING: 'eating'      // يمتلك الشوكتين ويأكل
  });

  const FORK_STATUS = Object.freeze({
    AVAILABLE: 'available',
    HELD: 'held'
  });

  // الأوضاع الداخلية
  const MODES = Object.freeze({
    DEADLOCK: 'deadlock',
    PREVENTION: 'prevention'
  });

  // قيم قائمة السيناريو في الواجهة (option values)
  const SCENARIOS = Object.freeze({
    CIRCULAR_WAIT: 'circular-wait',
    RESOURCE_ORDERING: 'resource-ordering'
  });

  const SYSTEM_STATUS = Object.freeze({
    RUNNING: 'running',
    DEADLOCK: 'deadlock'
  });

  const LANGUAGES = ['en', 'ar'];

  /* =============================================================
   * 2) الرسائل ثنائية اللغة
   *    المفاتيح log.request / log.acquire / log.release / log.deadlock
   *    موجودة في قالب الواجهة. الباقي مفاتيح إضافية من المحرك.
   * ============================================================= */
  const MESSAGES = {
    en: {
      'log.hungry': '{philosopher} is hungry',
      'log.request': '{philosopher} requests fork {fork}',
      'log.acquire': '{philosopher} acquires fork {fork}',
      'log.wait': '{philosopher} waits for fork {fork} (held by {holder})',
      'log.eating': '{philosopher} holds both forks and starts eating',
      'log.release': '{philosopher} releases fork {fork}',
      'log.thinking': '{philosopher} finished eating and goes back to thinking',
      'log.deadlock': 'Deadlock detected: circular wait {cycle}'
    },
    ar: {
      'log.hungry': '{philosopher} جائع',
      'log.request': '{philosopher} يطلب الشوكة {fork}',
      'log.acquire': '{philosopher} يحجز الشوكة {fork}',
      'log.wait': '{philosopher} ينتظر الشوكة {fork} (محجوزة بواسطة {holder})',
      'log.eating': '{philosopher} يمتلك الشوكتين ويبدأ الأكل',
      'log.release': '{philosopher} يحرّر الشوكة {fork}',
      'log.thinking': '{philosopher} أنهى الأكل ويعود للتفكير',
      'log.deadlock': 'تم اكتشاف Deadlock: دائرة انتظار {cycle}'
    }
  };

  // عزل النص اللاتيني (P1, F1) داخل النص العربي حتى لا ينقلب ترتيبه
  const LRI = '\u2066';
  const PDI = '\u2069';

  function formatMessage(key, params, lang) {
    const l = LANGUAGES.includes(lang) ? lang : 'en';
    const template = MESSAGES[l][key];
    if (!template) return key;
    return template.replace(/\{(\w+)\}/g, function (m, name) {
      const v = params && params[name] !== undefined ? String(params[name]) : '';
      return l === 'ar' ? LRI + v + PDI : v;
    });
  }

  /* =============================================================
   * أدوات مساعدة
   * ============================================================= */
  const pLabel = id => 'P' + (id + 1);
  const fLabel = id => 'F' + (id + 1);

  // مولّد أرقام عشوائية ببذرة ثابتة (نفس البذرة = نفس النتائج)
  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // يقبل قيم الواجهة (circular-wait / resource-ordering) أو الأسماء الداخلية
  function normalizeMode(value) {
    if (value === SCENARIOS.CIRCULAR_WAIT || value === MODES.DEADLOCK) return MODES.DEADLOCK;
    if (value === SCENARIOS.RESOURCE_ORDERING || value === MODES.PREVENTION) return MODES.PREVENTION;
    throw new Error('Unknown mode/scenario: ' + value);
  }

  /* =============================================================
   * 3) كلاس المحاكاة
   * ============================================================= */
  class DiningSimulation {
    /**
     * @param {Object} options
     *  scenario | mode : 'circular-wait' | 'resource-ordering' | 'deadlock' | 'prevention'
     *  language        : 'en' | 'ar'  (لغة الرسائل، الافتراضي en)
     *  seed            : بذرة العشوائية
     *  syncStart       : true = يجوع الجميع في الخطوة الأولى (يضمن ظهور سيناريو التعطل)
     *  thinkRange      : [min, max] مدة التفكير بالخطوات
     *  eatRange        : [min, max] مدة الأكل بالخطوات
     *  maxLogSize      : أقصى عدد أحداث محفوظة
     */
    constructor(options = {}) {
      const opts = Object.assign(
        {
          mode: MODES.DEADLOCK,
          language: 'en',
          seed: 12345,
          syncStart: true,
          thinkRange: [2, 4],
          eatRange: [2, 3],
          maxLogSize: 500
        },
        options
      );
      opts.mode = normalizeMode(options.scenario !== undefined ? options.scenario : opts.mode);
      delete opts.scenario;
      if (!LANGUAGES.includes(opts.language)) throw new Error('Unknown language: ' + opts.language);
      this.options = opts;
      this.reset();
    }

    /* =========================================================
     * إعادة البيانات إلى الحالة الأولية (اللغة والوضع يبقيان كما هما)
     * ========================================================= */
    reset() {
      this._rng = createRng(this.options.seed);
      this.tick = 0;
      this.status = SYSTEM_STATUS.RUNNING;
      this.deadlockInfo = null;
      this.events = [];
      this.lastStepEvents = [];

      // الفيلسوف i (P{i+1}) بين الشوكتين: i (F{i+1}) و (i+4)%5 (F{(i+4)%5+1})
      // أي أن F1 بين P1 و P2، وF5 بين P5 و P1، كما في الواجهة.
      // اليسرى = الشوكة i (جهة الفيلسوف التالي)، واليمنى = الشوكة (i+4)%5.
      this.philosophers = [];
      for (let i = 0; i < NUM; i++) {
        this.philosophers.push({
          id: i,
          state: STATES.THINKING,
          leftFork: i,
          rightFork: (i + NUM - 1) % NUM,
          heldForks: [],
          requesting: null,
          waitingFor: null,
          timer: this.options.syncStart ? 1 : this._randomIn(this.options.thinkRange),
          meals: 0,
          waitingTicks: 0
        });
      }

      this.forks = [];
      for (let i = 0; i < NUM; i++) {
        this.forks.push({ id: i, heldBy: null });
      }
      return this.getSnapshot();
    }

    /* =========================================================
     * الوضع / السيناريو / اللغة
     * ========================================================= */
    /** يقبل قيمة قائمة السيناريو في الواجهة مباشرة، ويعيد التهيئة */
    setScenario(value) {
      this.options.mode = normalizeMode(value);
      return this.reset();
    }

    /** نفس setScenario (للتوافق مع الاسم القديم) */
    setMode(value) {
      return this.setScenario(value);
    }

    getMode() {
      return this.options.mode;
    }

    /** يرجع قيمة السيناريو بصيغة الواجهة: circular-wait | resource-ordering */
    getScenario() {
      return this.options.mode === MODES.DEADLOCK ? SCENARIOS.CIRCULAR_WAIT : SCENARIOS.RESOURCE_ORDERING;
    }

    /** تغيير لغة الرسائل. لا يعيد التهيئة، والأحداث القديمة تُعرض بالعربية/الإنجليزية عند قراءتها */
    setLanguage(lang) {
      if (!LANGUAGES.includes(lang)) throw new Error('Unknown language: ' + lang);
      this.options.language = lang;
      return lang;
    }

    getLanguage() {
      return this.options.language;
    }

    /** تنسيق رسالة بمفتاحها وبارامتراتها بأي لغة */
    formatMessage(key, params, lang) {
      return formatMessage(key, params, lang || this.options.language);
    }

    /* =========================================================
     * تنفيذ خطوة واحدة
     * ========================================================= */
    step() {
      this.lastStepEvents = [];

      // بعد التعطل لا يستطيع أي فيلسوف التقدم
      if (this.status === SYSTEM_STATUS.DEADLOCK) {
        return this._stepResult(false);
      }

      this.tick++;
      for (const p of this.philosophers) {
        if (p.state === STATES.THINKING) this._stepThinking(p);
        else if (p.state === STATES.HUNGRY) this._stepHungry(p);
        else if (p.state === STATES.EATING) this._stepEating(p);
      }
      this._detectDeadlock();
      return this._stepResult(true);
    }

    /** تشغيل عدة خطوات أو حتى حدوث التعطل */
    run(maxSteps = 100) {
      for (let i = 0; i < maxSteps; i++) {
        if (this.status === SYSTEM_STATUS.DEADLOCK) break;
        this.step();
      }
      return this.getSnapshot();
    }

    // Thinking -> Hungry
    _stepThinking(p) {
      p.timer--;
      if (p.timer <= 0) {
        p.state = STATES.HUNGRY;
        p.waitingTicks = 0;
        this._log('log.hungry', p.id, null, {});
      }
    }

    // Hungry -> Eating (عند الحصول على الشوكتين)
    _stepHungry(p) {
      const order = this._acquisitionOrder(p);
      const nextForkId = order.find(id => !p.heldForks.includes(id));
      const fork = this.forks[nextForkId];

      // Request
      if (p.requesting !== nextForkId) {
        p.requesting = nextForkId;
        this._log('log.request', p.id, nextForkId, {});
      }

      if (fork.heldBy === null) {
        // Allocation
        fork.heldBy = p.id;
        p.heldForks.push(nextForkId);
        p.requesting = null;
        p.waitingFor = null;
        this._log('log.acquire', p.id, nextForkId, {});
        if (p.heldForks.length === 2) this._startEating(p);
      } else {
        // Wait
        if (p.waitingFor !== nextForkId) {
          p.waitingFor = nextForkId;
          this._log('log.wait', p.id, nextForkId, { holder: pLabel(fork.heldBy) });
        }
        p.waitingTicks++;
      }
    }

    _startEating(p) {
      p.state = STATES.EATING;
      p.timer = this._randomIn(this.options.eatRange);
      p.waitingFor = null;
      p.waitingTicks = 0;
      this._log('log.eating', p.id, null, {});
    }

    // Eating -> Thinking (مع تحرير الشوكتين)
    _stepEating(p) {
      p.timer--;
      if (p.timer > 0) return;

      for (const forkId of p.heldForks) {
        this.forks[forkId].heldBy = null;
        this._log('log.release', p.id, forkId, {});
      }
      p.heldForks = [];
      p.meals++;
      p.state = STATES.THINKING;
      p.timer = this._randomIn(this.options.thinkRange);
      this._log('log.thinking', p.id, null, {});
    }

    /* =========================================================
     * ترتيب حجز الشوكات (الفرق بين السيناريوهين)
     * ========================================================= */
    _acquisitionOrder(p) {
      const left = p.leftFork;
      const right = p.rightFork;
      if (this.options.mode === MODES.PREVENTION) {
        // Resource Ordering: الشوكة ذات الرقم الأصغر أولًا دائمًا
        return left < right ? [left, right] : [right, left];
      }
      // circular-wait: اليسرى أولًا ثم اليمنى
      return [left, right];
    }

    /* =========================================================
     * اكتشاف الـ Deadlock (دائرة في مخطط الانتظار)
     * ========================================================= */
    _detectDeadlock() {
      const cycle = this._findWaitCycle();
      if (cycle) {
        this.status = SYSTEM_STATUS.DEADLOCK;
        this.deadlockInfo = { tick: this.tick, cycle: cycle.slice() };
        this._log('log.deadlock', null, null, {
          cycle: this._cycleText(cycle)
        });
      }
    }

    _cycleText(cycle) {
      return cycle.map(pLabel).concat(pLabel(cycle[0])).join(' → ');
    }

    // رقم الفيلسوف الذي ينتظره p، أو null إذا لم يكن ينتظر أحدًا
    _blockedBy(p) {
      if (p.state !== STATES.HUNGRY || typeof p.waitingFor !== 'number') return null;
      return this.forks[p.waitingFor].heldBy;
    }

    _findWaitCycle() {
      for (const start of this.philosophers) {
        const path = [];
        let cur = start.id;
        while (cur !== null && !path.includes(cur)) {
          path.push(cur);
          cur = this._blockedBy(this.philosophers[cur]);
        }
        if (cur !== null) return path.slice(path.indexOf(cur));
      }
      return null;
    }

    /** مخطط الانتظار: from ينتظر to بسبب الشوكة fork (للأسهم في الواجهة) */
    getWaitForGraph() {
      const edges = [];
      for (const p of this.philosophers) {
        const to = this._blockedBy(p);
        if (to !== null) {
          edges.push({
            from: p.id, to: to, fork: p.waitingFor,
            fromLabel: pLabel(p.id), toLabel: pLabel(to), forkLabel: fLabel(p.waitingFor)
          });
        }
      }
      return edges;
    }

    /* =========================================================
     * إرجاع الحالات والأحداث (نسخ آمنة، لا تعدّل الداخل)
     * ========================================================= */
    getPhilosophers() {
      const inCycle = this.deadlockInfo ? this.deadlockInfo.cycle : [];
      return this.philosophers.map(p => {
        const order = this._acquisitionOrder(p);
        return {
          id: p.id,
          label: pLabel(p.id),            // P1..P5
          domId: 'p' + (p.id + 1),        // p1..p5 (id العنصر في HTML)
          state: p.state,                 // thinking | hungry | eating
          leftFork: p.leftFork,
          rightFork: p.rightFork,
          leftForkLabel: fLabel(p.leftFork),
          rightForkLabel: fLabel(p.rightFork),
          pickupOrder: order.slice(),
          pickupOrderLabels: order.map(fLabel),
          heldForks: p.heldForks.slice(),
          heldForkLabels: p.heldForks.map(fLabel),
          waitingFor: p.waitingFor,
          waitingForLabel: p.waitingFor === null ? null : fLabel(p.waitingFor),
          timer: p.timer,
          meals: p.meals,
          waitingTicks: p.waitingTicks,
          inDeadlock: this.status === SYSTEM_STATUS.DEADLOCK && inCycle.includes(p.id) // data-deadlocked
        };
      });
    }

    getForks() {
      return this.forks.map(f => ({
        id: f.id,
        label: fLabel(f.id),              // F1..F5
        domId: 'f' + (f.id + 1),          // f1..f5
        heldBy: f.heldBy,
        heldByLabel: f.heldBy === null ? null : pLabel(f.heldBy), // لشارة المالك .fork-owner
        status: f.heldBy === null ? FORK_STATUS.AVAILABLE : FORK_STATUS.HELD // data-state
      }));
    }

    getSystemState() {
      const count = s => this.philosophers.filter(p => p.state === s).length;
      const cycle = this.deadlockInfo ? this.deadlockInfo.cycle.slice() : [];
      const availableForks = this.forks.filter(f => f.heldBy === null).length;
      return {
        mode: this.options.mode,
        scenario: this.getScenario(),
        language: this.options.language,
        tick: this.tick,
        stepCount: this.tick,                              // #step-count
        status: this.status,
        isDeadlocked: this.status === SYSTEM_STATUS.DEADLOCK,
        deadlockCycle: cycle,
        deadlockCycleLabels: cycle.map(pLabel),
        deadlockCycleText: cycle.length ? this._cycleText(cycle) : '',
        thinkingCount: count(STATES.THINKING),
        hungryCount: count(STATES.HUNGRY),
        eatingCount: count(STATES.EATING),
        availableForks: availableForks,                    // #available-count
        heldForks: NUM - availableForks,
        waitingPhilosophers: this.philosophers.filter(p => this._blockedBy(p) !== null).length, // #waiting-count
        totalMeals: this.philosophers.reduce((s, p) => s + p.meals, 0)
      };
    }

    /** كل الأحداث، والحقل message بلغة المحاكاة الحالية */
    getEvents() {
      return this.events.map(e => this._localize(e));
    }

    /** أحداث آخر خطوة فقط */
    getLastStepEvents() {
      return this.lastStepEvents.map(e => this._localize(e));
    }

    getSnapshot() {
      return {
        system: this.getSystemState(),
        philosophers: this.getPhilosophers(),
        forks: this.getForks(),
        waitForGraph: this.getWaitForGraph(),
        events: this.getLastStepEvents()
      };
    }

    _stepResult(advanced) {
      const snap = this.getSnapshot();
      snap.advanced = advanced;
      return snap;
    }

    _localize(e) {
      return Object.assign({}, e, {
        params: Object.assign({}, e.params),
        messages: Object.assign({}, e.messages),
        message: e.messages[this.options.language]
      });
    }

    /* =========================================================
     * التحقق من سلامة الحالة (للاختبارات). المصفوفة الفارغة = سليم
     * ========================================================= */
    checkInvariants() {
      const errors = [];

      for (const f of this.forks) {
        if (f.heldBy !== null) {
          const owner = this.philosophers[f.heldBy];
          if (!owner || !owner.heldForks.includes(f.id)) {
            errors.push('Fork ' + f.id + ' is held by a philosopher who does not list it');
          }
        }
      }

      for (const p of this.philosophers) {
        if (new Set(p.heldForks).size !== p.heldForks.length) {
          errors.push('Philosopher ' + p.id + ' holds the same fork twice');
        }
        for (const fid of p.heldForks) {
          if (this.forks[fid].heldBy !== p.id) {
            errors.push('Philosopher ' + p.id + ' claims fork ' + fid + ' but is not its holder');
          }
          if (fid !== p.leftFork && fid !== p.rightFork) {
            errors.push('Philosopher ' + p.id + ' holds a fork that is not one of his two');
          }
        }
        if (p.state === STATES.EATING && p.heldForks.length !== 2) {
          errors.push('Philosopher ' + p.id + ' is eating without both forks');
        }
        if (p.state === STATES.THINKING && p.heldForks.length !== 0) {
          errors.push('Philosopher ' + p.id + ' is thinking but still holds forks');
        }
      }

      // الجاران يتشاركان شوكة فلا يأكلان معًا
      for (let i = 0; i < NUM; i++) {
        const a = this.philosophers[i];
        const b = this.philosophers[(i + 1) % NUM];
        if (a.state === STATES.EATING && b.state === STATES.EATING) {
          errors.push('Neighbors ' + a.id + ' and ' + b.id + ' are eating together');
        }
      }
      return errors;
    }

    /* ---------------- دوال داخلية ---------------- */
    _randomIn(range) {
      return range[0] + Math.floor(this._rng() * (range[1] - range[0] + 1));
    }

    /**
     * تسجيل حدث. كل حدث يحمل:
     *  key     : مفتاح الترجمة (مثل log.acquire)
     *  params  : بارامترات القالب (philosopher, fork, holder, cycle)
     *  messages: النص الجاهز بالإنجليزية والعربية
     */
    _log(key, philosopherId, forkId, extraParams) {
      const params = Object.assign({}, extraParams);
      if (philosopherId !== null) params.philosopher = pLabel(philosopherId);
      if (forkId !== null) params.fork = fLabel(forkId);

      const event = {
        tick: this.tick,
        type: key.replace('log.', ''),   // hungry | request | acquire | wait | eating | release | thinking | deadlock
        key: key,
        philosopher: philosopherId,
        fork: forkId,
        philosopherLabel: philosopherId === null ? null : pLabel(philosopherId),
        forkLabel: forkId === null ? null : fLabel(forkId),
        params: params,
        messages: {
          en: formatMessage(key, params, 'en'),
          ar: formatMessage(key, params, 'ar')
        }
      };
      this.events.push(event);
      if (this.events.length > this.options.maxLogSize) this.events.shift();
      this.lastStepEvents.push(event);
    }
  }

  /* =============================================================
   * 4) الاختبارات الذاتية  (node simulation.js)
   * ============================================================= */
  function runSelfTests(verbose) {
    const results = [];
    function test(name, fn) {
      try { fn(); results.push({ name: name, passed: true }); }
      catch (e) { results.push({ name: name, passed: false, error: e.message }); }
    }
    function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }

    test('5 philosophers + 5 forks, P/F labels, F1 between P1 and P2', () => {
      const sim = new DiningSimulation();
      const ps = sim.getPhilosophers();
      const fs = sim.getForks();
      assert(ps.length === 5 && fs.length === 5, 'counts');
      ps.forEach((p, i) => {
        assert(p.label === 'P' + (i + 1) && p.domId === 'p' + (i + 1), 'philosopher label/domId');
        assert(p.state === STATES.THINKING, 'initial state');
        assert(p.leftFork === i && p.rightFork === (i + 4) % 5, 'fork assignment');
      });
      fs.forEach((f, i) => {
        assert(f.label === 'F' + (i + 1) && f.domId === 'f' + (i + 1), 'fork label/domId');
        assert(f.status === 'available' && f.heldBy === null && f.heldByLabel === null, 'initial fork');
      });
      // F1 (id 0) is adjacent to P1 (id 0) and P2 (id 1); F5 (id 4) to P5 and P1
      const adj = id => ps.filter(p => p.leftFork === id || p.rightFork === id).map(p => p.label).sort();
      assert(adj(0).join() === 'P1,P2', 'F1 adjacency');
      assert(adj(4).join() === 'P1,P5', 'F5 adjacency');
    });

    test('state transitions only Thinking→Hungry→Eating→Thinking', () => {
      const allowed = {
        thinking: ['thinking', 'hungry'],
        hungry: ['hungry', 'eating'],
        eating: ['eating', 'thinking']
      };
      const sim = new DiningSimulation({ scenario: 'resource-ordering' });
      let prev = sim.getPhilosophers().map(p => p.state);
      for (let i = 0; i < 300; i++) {
        sim.step();
        const cur = sim.getPhilosophers().map(p => p.state);
        cur.forEach((s, k) => assert(allowed[prev[k]].includes(s), prev[k] + ' → ' + s));
        prev = cur;
      }
    });

    test('fork allocation/release is consistent; neighbors never eat together (300 steps × 10 seeds × 2 modes)', () => {
      for (let seed = 1; seed <= 10; seed++) {
        ['resource-ordering', 'circular-wait'].forEach(scenario => {
          const sim = new DiningSimulation({ scenario: scenario, seed: seed, syncStart: seed % 2 === 0 });
          for (let i = 0; i < 300; i++) {
            sim.step();
            const errs = sim.checkInvariants();
            assert(errs.length === 0, errs.join(' | '));
          }
        });
      }
    });

    test('forks are released after eating', () => {
      const sim = new DiningSimulation({ scenario: 'resource-ordering' });
      let released = 0;
      for (let i = 0; i < 100; i++) released += sim.step().events.filter(e => e.key === 'log.release').length;
      assert(released > 0, 'no release events');
    });

    test('circular-wait: real deadlock within 5 steps, 5-philosopher cycle', () => {
      const sim = new DiningSimulation({ scenario: 'circular-wait' });
      sim.run(10);
      const s = sim.getSystemState();
      assert(s.isDeadlocked, 'deadlock not detected');
      assert(s.tick <= 5, 'too slow: ' + s.tick);
      assert(s.deadlockCycle.length === 5, 'cycle length');
      assert(s.waitingPhilosophers === 5 && s.availableForks === 0, 'waiting/available counts');
      sim.getPhilosophers().forEach((p, i) => {
        assert(p.state === 'hungry', 'all hungry');
        assert(p.heldForks.length === 1 && p.heldForks[0] === p.leftFork, 'holds left fork');
        assert(p.waitingFor === p.rightFork, 'waits for right fork');
        assert(p.inDeadlock === true, 'inDeadlock flag');
      });
      sim.getForks().forEach(f => assert(f.status === 'held' && f.heldByLabel !== null, 'fork held with owner'));
      assert(sim.getWaitForGraph().length === 5, 'wait-for graph edges');
    });

    test('after deadlock nothing changes', () => {
      const sim = new DiningSimulation({ scenario: 'circular-wait' });
      sim.run(10);
      const before = JSON.stringify(sim.getPhilosophers());
      const r = sim.step();
      assert(r.advanced === false && r.events.length === 0, 'should not advance');
      assert(JSON.stringify(sim.getPhilosophers()) === before, 'state changed');
    });

    test('resource-ordering: every philosopher picks the lower-numbered fork first', () => {
      const sim = new DiningSimulation({ scenario: 'resource-ordering' });
      sim.getPhilosophers().forEach(p => {
        assert(p.pickupOrder[0] < p.pickupOrder[1], p.label + ' order ' + p.pickupOrderLabels.join());
      });
      // P1 (forks F5,F1) must start with F1
      assert(sim.getPhilosophers()[0].pickupOrderLabels.join() === 'F1,F5', 'P1 order');
    });

    test('resource-ordering: no deadlock and everyone eats (2000 steps × 20 seeds × 2 start modes)', () => {
      for (let seed = 1; seed <= 20; seed++) {
        [true, false].forEach(syncStart => {
          const sim = new DiningSimulation({ scenario: 'resource-ordering', seed: seed, syncStart: syncStart });
          sim.run(2000);
          assert(!sim.getSystemState().isDeadlocked, 'deadlock with seed ' + seed);
          assert(sim.getPhilosophers().every(p => p.meals > 0), 'a philosopher starved (seed ' + seed + ')');
        });
      }
    });

    test('reset restores the initial state and results are reproducible', () => {
      const sim = new DiningSimulation({ scenario: 'resource-ordering', seed: 7 });
      sim.run(50);
      const first = JSON.stringify(sim.getSnapshot());
      sim.reset();
      const s = sim.getSystemState();
      assert(s.tick === 0 && s.availableForks === 5 && s.waitingPhilosophers === 0, 'not reset');
      assert(sim.getEvents().length === 0, 'log not cleared');
      assert(sim.getPhilosophers().every(p => p.state === 'thinking' && !p.inDeadlock), 'seats not reset');
      sim.run(50);
      assert(JSON.stringify(sim.getSnapshot()) === first, 'not reproducible');
    });

    test('scenario values from the UI work (circular-wait / resource-ordering)', () => {
      const sim = new DiningSimulation({ scenario: 'circular-wait' });
      assert(sim.getScenario() === 'circular-wait', 'initial scenario');
      sim.run(10);
      assert(sim.getSystemState().isDeadlocked, 'should deadlock');
      sim.setScenario('resource-ordering');
      assert(sim.getScenario() === 'resource-ordering' && sim.getMode() === 'prevention', 'scenario not switched');
      assert(sim.getSystemState().tick === 0 && !sim.getSystemState().isDeadlocked, 'not reset');
      sim.run(200);
      assert(!sim.getSystemState().isDeadlocked, 'deadlock in resource-ordering');
      let threw = false;
      try { sim.setScenario('nonsense'); } catch (e) { threw = true; }
      assert(threw, 'invalid scenario should throw');
    });

    test('bilingual events: keys/params kept, language switch re-renders, no unreplaced placeholders', () => {
      const validKeys = ['log.hungry', 'log.request', 'log.acquire', 'log.wait',
        'log.eating', 'log.release', 'log.thinking', 'log.deadlock'];
      const sim = new DiningSimulation({ scenario: 'circular-wait', language: 'en' });
      sim.run(10);
      const en = sim.getEvents();
      assert(en.length > 0, 'no events');
      en.forEach(e => {
        assert(validKeys.includes(e.key), 'unknown key ' + e.key);
        assert(e.message === e.messages.en, 'english message');
        assert(!/[{}]/.test(e.messages.en) && !/[{}]/.test(e.messages.ar), 'unreplaced placeholder in ' + e.key);
      });
      sim.setLanguage('ar');
      const ar = sim.getEvents();
      assert(ar.length === en.length, 'events lost on language change');
      ar.forEach((e, i) => {
        assert(e.key === en[i].key && JSON.stringify(e.params) === JSON.stringify(en[i].params), 'key/params changed');
        assert(e.message === e.messages.ar, 'arabic message');
        assert(/[\u0600-\u06FF]/.test(e.message), 'message is not Arabic: ' + e.message);
      });
      assert(sim.formatMessage('log.acquire', { philosopher: 'P2', fork: 'F2' }, 'en') === 'P2 acquires fork F2', 'formatMessage en');
      assert(sim.getLanguage() === 'ar', 'language getter');
      sim.reset();
      assert(sim.getLanguage() === 'ar', 'reset must keep language');
      let threw = false;
      try { sim.setLanguage('fr'); } catch (e) { threw = true; }
      assert(threw, 'invalid language should throw');
    });

    test('UI contract: fork data-state values, owner labels, status counters', () => {
      const sim = new DiningSimulation({ scenario: 'resource-ordering' });
      for (let i = 0; i < 100; i++) {
        sim.step();
        const s = sim.getSystemState();
        const forks = sim.getForks();
        forks.forEach(f => {
          assert(f.status === 'available' || f.status === 'held', 'bad fork status');
          assert((f.status === 'held') === (f.heldByLabel !== null), 'owner label mismatch');
        });
        assert(s.availableForks + s.heldForks === 5, 'fork counts');
        assert(s.availableForks === forks.filter(f => f.status === 'available').length, 'available count');
        assert(s.stepCount === i + 1, 'step count');
      }
    });

    const passed = results.filter(r => r.passed).length;
    if (verbose !== false && typeof console !== 'undefined') {
      results.forEach(r => console.log((r.passed ? '✔ ' : '✘ ') + r.name + (r.passed ? '' : '  →  ' + r.error)));
      console.log('\nResult: ' + passed + '/' + results.length + ' tests passed');
    }
    return { passed: passed, total: results.length, results: results };
  }

  // تشغيل الاختبارات عند تنفيذ الملف مباشرة بـ Node
  if (typeof module === 'object' && typeof require === 'function' && require.main === module) {
    const r = runSelfTests(true);
    process.exit(r.passed === r.total ? 0 : 1);
  }

  return {
    DiningSimulation: DiningSimulation,
    STATES: STATES,
    FORK_STATUS: FORK_STATUS,
    MODES: MODES,
    SCENARIOS: SCENARIOS,
    SYSTEM_STATUS: SYSTEM_STATUS,
    MESSAGES: MESSAGES,
    formatMessage: formatMessage,
    runSelfTests: runSelfTests
  };
});
