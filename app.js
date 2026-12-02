const key = 'orgo-exam3-confidence-v1';
const mechanismKey = 'orgo-exam3-mechanism-confidence-v1';
function loadRatings(storageKey) {
  const ratings = {};
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    for (const card of sheetDeck) {
      if ([1, 2, 3, 4].includes(saved?.[card.id])) ratings[card.id] = saved[card.id];
    }
  } catch {}
  return ratings;
}
const ratings = {reaction: loadRatings(key), mechanism: loadRatings(mechanismKey)};
function ratingGroup() { return options.mode === 'mechanism' ? 'mechanism' : 'reaction'; }
const $ = id => document.getElementById(id);
const settingsKey = 'orgo-exam3-settings-v1';
const options = {mode: 'mixed', topic: 'all', order: 'adaptive', speed: '1'};
try {
  const stored = JSON.parse(localStorage.getItem(settingsKey));
  for (const [name, allowed] of Object.entries({mode: ['mixed','reagents','product','mechanism'], topic: ['all','alkenes','alkynes','alcohols','halides','epoxides','carbonyls'], order: ['adaptive','random'], speed: ['0.5','1','2','0']})) {
    if (stored && allowed.includes(stored[name])) options[name] = stored[name];
  }
} catch {}
const topicOf = card => card.id <= 12 ? 'alkenes' : card.id <= 18 ? 'alkynes' : card.id <= 28 ? 'alcohols' : card.id <= 31 ? 'halides' : card.id <= 36 ? 'epoxides' : 'carbonyls';
let sheetBeta = false;
function availableCards() { return sheetBeta ? sheetDeck : deck; }
function selectionKey() { return sheetBeta ? 'orgo-exam3-sheet-selected-v1' : 'orgo-exam3-selected-v1'; }
function loadSelection() {
  const cards = availableCards();
  try {
    const saved = JSON.parse(localStorage.getItem(selectionKey()));
    if (Array.isArray(saved)) return new Set(saved.filter(id => cards.some(card => card.id === id)));
  } catch {}
  return new Set(cards.filter(card => options.topic === 'all' || topicOf(card) === options.topic).map(card => card.id));
}
let selected = loadSelection();
function activeDeck() { return availableCards().filter(card => selected.has(card.id)); }
function practiceDeck() {
  const cards = activeDeck();
  return options.mode === 'mechanism' ? cards.filter(card => mechanismFor(card.id)) : cards;
}
function updateProgress() {
  const pool = practiceDeck();
  const noun = options.mode === 'mechanism' ? 'mechanisms' : 'reactions';
  const rated = pool.filter(card => ratings[ratingGroup()][card.id]).length;
  $('progress-meter').max = Math.max(pool.length, 1);
  $('progress-meter').value = rated;
  $('progress').textContent = `${rated} / ${pool.length} ${noun} rated`;
}
let current, mode, revealed = false, last = null, count = 0, attempt = null;
function save() { try { localStorage.setItem(options.mode === 'mechanism' ? mechanismKey : key, JSON.stringify(ratings[ratingGroup()])); } catch {} }
function choose() {
  const available = practiceDeck();
  const candidates = available.length > 1 ? available.filter(card => card.id !== last) : available;
  const weights = candidates.map(card => options.order === 'random' ? 1 : [8, 5, 3, 1][(ratings[ratingGroup()][card.id] || 1) - 1]);
  let pick = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  return candidates.find((card, index) => (pick -= weights[index]) < 0) || candidates.at(-1);
}
function updateVisibility() {
  const label = revealed ? 'Complete reaction with reagents and products.' : mode === 'reagents'
    ? 'Starting structure and product. Work out the reagents.'
    : 'Starting structure and reagents. Work out the product.';
  $('reaction').setAttribute('aria-label', label);
  if (current.id === 1) renderSheetReaction($('reaction'), sheetDeck[0], mode, revealed);
  else if (sheetBeta) renderSheetReaction($('reaction'), current, mode, revealed);
  else renderReagentRoutes($('reaction'), current, mode, revealed);
}
let cancelMorph = null;
function stopMorph() {
  if (cancelMorph) cancelMorph();
  cancelMorph = null;
}
function finishMorph() {
  stopMorph();
  attempt.advance();
  paintMechanism();
}
function animateStep() {
  const svg = $('mech-svg');
  if (options.speed === '0' || reducedMotion.matches) {
    finishMorph();
    return;
  }
  const view = attempt.view();
  const plan = makeMorphPlan(mechanismFor(current.id), view.stepNumber - 1, svg.clientWidth < 460, view.arrows, {
    scene: view.sceneKey, next: view.nextSceneKey
  });
  $('mech-show').textContent = 'Skip animation';
  $('mech-show').disabled = false;
  $('mech-status').textContent = view.status;
  $('mech-reveal').hidden = true;
  $('mech-undo').disabled = true;
  cancelMorph = playMechanismMorph(svg, plan, view.arrows, () => Number(options.speed), finishMorph);
}
function next(requestedId) {
  stopMorph();
  $('feedback').hidden = options.mode === 'mechanism';
  revealed = false;
  updateProgress();
  const pool = practiceDeck();
  const noSelection = activeDeck().length === 0;
  const noMechanism = options.mode === 'mechanism' && !noSelection && pool.length === 0;
  $('empty-selection').hidden = !noSelection && !noMechanism;
  $('empty-selection').textContent = noMechanism
    ? 'None of the selected reactions has a mechanism drawing yet.'
    : 'Select at least one reaction in Practice settings.';
  $('study-card').hidden = pool.length === 0;
  if (!pool.length) { current = null; return; }
  current = pool.find(card => card.id === requestedId) || choose(); last = current.id; count++;
  $('jump-card').value = current.id;
  $('original-notes').open = false;
  $('answer').src = current.image;
  $('session-count').textContent = `Card ${String(count).padStart(2, '0')}`;
  updateProgress();
  if (options.mode === 'mechanism') { startMechanism(); return; }
  attempt = null;
  $('mechanism').hidden = true;
  $('practice-content').hidden = false;
  mode = options.mode === 'mixed' ? (Math.random() < .5 ? 'reagents' : 'product') : options.mode;
  $('mode-label').textContent = mode === 'reagents' ? 'Conditions' : 'Product recall';
  $('question').textContent = mode === 'reagents' ? 'What reagents and conditions are needed?' : 'What product forms?';
  const routes = sheetBeta ? current.paths[0].routes : reagentRoutes.get(current.id);
  let instruction = '';
  if (mode === 'reagents' && sheetBeta && current.paths.length > 1) {
    instruction = 'Give the conditions for each row.';
  } else if (mode === 'reagents' && routes.length > 1) {
    instruction = 'Give any one valid set of conditions.';
  }
  $('instruction').textContent = instruction;
  $('practice-content').classList.remove('zoomed');
  $('reaction-zoom').textContent = 'Enlarge diagram';
  $('reaction-zoom').setAttribute('aria-pressed', 'false');
  $('solution').hidden = true; $('reveal').hidden = false;
  updateVisibility();
}
function startMechanism() {
  $('mechanism').classList.remove('zoomed');
  $('mech-zoom').setAttribute('aria-pressed', 'false');
  $('mech-zoom').textContent = 'Enlarge drawing';
  const mechanism = mechanismFor(current.id);
  attempt = createAttempt(mechanism);
  $('mech-overview').open = true;
  if (current.id === 1) renderSheetReaction($('mech-scheme'), sheetDeck[0], 'mechanism', true);
  else if (sheetBeta) renderSheetReaction($('mech-scheme'), current, 'mechanism', true);
  else renderReagentRoutes($('mech-scheme'), current, 'mechanism', true, mechanism);
  $('mech-stages').replaceChildren(...mechanism.steps.map(step => {
    const item = document.createElement('li');
    item.textContent = step.title;
    return item;
  }));
  $('practice-content').hidden = true;
  $('mechanism').hidden = false;
  $('reveal').hidden = true;
  $('mode-label').textContent = 'Mechanism practice · In development';
  $('question').textContent = current.name;
  paintMechanism();
}
function paintMechanism(outcome) {
  const view = attempt.view();
  renderHydrationStep($('hydration-step-3d'), current.id === 1 ? (view.finished ? 3 : view.stepNumber - 1) : null);
  renderMechanism($('mech-svg'), view, outcome, Number(options.speed));
  $('instruction').textContent = view.prompt;
  $('mech-step').textContent = view.finished ? 'Product' : `Step ${view.stepNumber} of ${view.stepCount}`;
  Array.from($('mech-stages').children).forEach((item, index) => {
    if (!view.finished && index + 1 === view.stepNumber) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
  $('mech-flow').hidden = view.locked;
  $('mech-from').classList.toggle('active', !view.selectedId);
  $('mech-to').classList.toggle('active', Boolean(view.selectedId));
  const companions = (view.scene.annotations || []).filter(item => item.formula).map(item => item.formula);
  $('mech-companions').hidden = !companions.length;
  $('mech-companions').textContent = companions.join(' · ');
  $('arrow-count').hidden = view.finished;
  $('arrow-count').textContent = view.arrowCount === 0 ? '0 arrows · Workup' : `${view.arrowCount} ${view.arrowCount === 1 ? 'arrow' : 'arrows'}`;
  $('mech-status').textContent = view.status;
  $('mech-status').classList.toggle('is-bad', view.bad);
  $('mech-undo').disabled = !view.canUndo;
  $('mech-reveal').hidden = view.locked;
  $('mech-show').disabled = !view.locked && !view.canCheck;
  $('mech-show').hidden = view.finished;
  $('mech-show').textContent = view.locked ? (view.stepNumber === view.stepCount ? 'See product' : 'Next step') : 'Check step';
  $('solution').hidden = !view.finished;
  if (view.finished) revealed = true;
}
function onMechanismAtom(id) {
  if (!attempt || attempt.click(id).ignored) return;
  const keyboardFocus = $('mech-svg').contains(document.activeElement);
  paintMechanism();
  if (keyboardFocus) {
    const target = attempt.view().locked ? $('mech-show') : $('mech-svg').querySelector(`[data-id="${CSS.escape(id)}"]`);
    target?.focus();
  }
}
function reveal() {
  if (options.mode === 'mechanism' || !current || revealed) return;
  revealed = true; updateVisibility();
  $('solution').hidden = false; $('reveal').hidden = true;
}
function rate(rating) {
  if (!current || !revealed || ![1, 2, 3, 4].includes(rating)) return;
  ratings[ratingGroup()][current.id] = rating; save();
  if (sheetBeta) recordStudyAnswer('reaction', current.id, rating);
  $('feedback').textContent = `Saved · ${rating * 25}% confidence`;
  next();
}
$('reveal').onclick = reveal;
document.querySelectorAll('[data-rating]').forEach(button => button.onclick = () => rate(Number(button.dataset.rating)));
$('reset').onclick = () => {
  if (confirm(`Clear all ${ratingGroup()} confidence ratings on this device?`)) {
    ratings[ratingGroup()] = {}; save(); $('feedback').textContent = 'Progress cleared. Start fresh.'; next();
  }
};
for (const [name, id] of Object.entries({mode: 'practice-mode', order: 'practice-order'})) {
  $(id).value = options[name];
  $(id).onchange = () => {
    options[name] = $(id).value;
    try { localStorage.setItem(settingsKey, JSON.stringify(options)); } catch {}
    updateJumpList();
    $('feedback').textContent = 'Practice options updated.';
    next();
  };
}
const groupNames = {alkenes:'Alkenes', alkynes:'Alkynes', alcohols:'Alcohols', halides:'Alkyl halides', epoxides:'Epoxides', carbonyls:'Carbonyls'};
const cardInputs = new Map(), groupInputs = new Map();
$('animation-speed').value = options.speed;
$('animation-speed').onchange = () => {
  options.speed = $('animation-speed').value;
  try { localStorage.setItem(settingsKey, JSON.stringify(options)); } catch {}
  if (cancelMorph && options.speed === '0') finishMorph();
};
function updateJumpList() {
  $('speed-label').hidden = options.mode !== 'mechanism';
  $('jump-label').hidden = options.mode !== 'mechanism';
  if ($('jump-label').hidden) return;
  const pool = practiceDeck();
  $('jump-card').replaceChildren(...pool.map(card => new Option(card.name, card.id)));
  $('jump-card').disabled = !pool.length;
  if (current) $('jump-card').value = current.id;
}
$('jump-card').onchange = () => next(Number($('jump-card').value));
function selectionChanged(requestedId) {
  updateJumpList();
  try { localStorage.setItem(selectionKey(), JSON.stringify([...selected])); } catch {}
  for (const [id, input] of cardInputs) input.checked = selected.has(id);
  for (const [topic, input] of groupInputs) {
    const cards = availableCards().filter(card => topicOf(card) === topic);
    const total = cards.filter(card => selected.has(card.id)).length;
    input.checked = total === cards.length;
    input.indeterminate = total > 0 && total < cards.length;
  }
  $('selection-count').textContent = `${selected.size} / ${availableCards().length} selected`;
  updateProgress();
  if (!current || !selected.has(current.id)) next(requestedId);
}
function buildChecklist() {
  cardInputs.clear();
  groupInputs.clear();
  $('reaction-checklist').replaceChildren();
  for (const [topic, name] of Object.entries(groupNames)) {
    const group = document.createElement('fieldset');
    const legend = document.createElement('legend');
    const groupLabel = document.createElement('label');
    const groupInput = document.createElement('input');
    groupInput.type = 'checkbox'; groupInput.checked = true;
    groupLabel.append(groupInput, document.createTextNode(name)); legend.append(groupLabel); group.append(legend);
    groupInputs.set(topic, groupInput);
    groupInput.onchange = () => {
      for (const card of availableCards().filter(card => topicOf(card) === topic)) groupInput.checked ? selected.add(card.id) : selected.delete(card.id);
      selectionChanged();
    };
    for (const card of availableCards().filter(card => topicOf(card) === topic)) {
      const label = document.createElement('label'); label.className = 'reaction-choice';
      const input = document.createElement('input'); input.type = 'checkbox'; input.checked = selected.has(card.id);
      input.onchange = () => { input.checked ? selected.add(card.id) : selected.delete(card.id); selectionChanged(); };
      label.append(input, document.createTextNode(card.name));
      group.append(label); cardInputs.set(card.id, input);
    }
    $('reaction-checklist').append(group);
  }
}
function toggleSheetBeta() {
  const previousId = current?.id;
  sheetBeta = !sheetBeta;
  $('sheet-beta').hidden = !sheetBeta;
  selected = loadSelection();
  current = null;
  last = null;
  count = 0;
  $('feedback').textContent = '';
  buildChecklist();
  selectionChanged(previousId);
  setDashboardBeta(sheetBeta);
}
$('select-all').onclick = () => { selected = new Set(availableCards().map(card => card.id)); selectionChanged(); };
$('clear-all').onclick = () => { selected.clear(); selectionChanged(); };
$('mech-svg').addEventListener('click', event => {
  const target = event.target.closest('.atom, .bond-hit');
  if (target) onMechanismAtom(target.dataset.id);
});
$('mech-svg').addEventListener('keydown', event => {
  const target = event.target.closest && event.target.closest('.atom, .bond-hit');
  if (!target || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  event.stopPropagation();
  onMechanismAtom(target.dataset.id);
});
$('mech-zoom').onclick = () => {
  const enlarged = $('mechanism').classList.toggle('zoomed');
  $('mech-zoom').setAttribute('aria-pressed', String(enlarged));
  $('mech-zoom').textContent = enlarged ? 'Fit drawing' : 'Enlarge drawing';
  if (cancelMorph) finishMorph();
  else paintMechanism();
};
$('mech-undo').onclick = () => {
  if (!attempt) return;
  attempt.undo();
  paintMechanism();
};
$('mech-reveal').onclick = () => {
  if (!attempt) return;
  attempt.reveal();
  paintMechanism();
  $('mech-show').focus();
};
$('mech-show').onclick = () => {
  if (!attempt) return;
  if (cancelMorph) { finishMorph(); return; }
  if (attempt.view().locked) { animateStep(); return; }
  const outcome = attempt.check();
  if (outcome === 'correct') animateStep();
  else paintMechanism(outcome);
};
document.addEventListener('keydown', event => {
  if (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && event.code === 'KeyB') {
    event.preventDefault();
    if (!event.repeat) toggleSheetBeta();
    return;
  }
  if (sheetBeta && dashboardView !== 'reactions') return;
  if (['SELECT', 'INPUT', 'TEXTAREA'].includes(event.target.tagName) || event.target.isContentEditable) return;
  if (options.mode === 'mechanism' && current && attempt && (event.ctrlKey || event.metaKey)
      && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (attempt.view().canUndo) $('mech-undo').click();
    return;
  }
  if (event.target.closest && event.target.closest('#mech-svg')) return;
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (options.mode === 'mechanism') {
    if (revealed && /^[1-4]$/.test(event.key)) { event.preventDefault(); rate(Number(event.key)); }
    return;
  }
  if (event.code === 'Space' && !['BUTTON', 'SUMMARY'].includes(event.target.tagName)) { event.preventDefault(); reveal(); }
  else if (/^[1-4]$/.test(event.key)) { event.preventDefault(); rate(Number(event.key)); }
});
const narrowLayout = window.matchMedia('(max-width: 800px)');
function sizeSettingsPanel() { $('settings-panel').open = !narrowLayout.matches; }
sizeSettingsPanel();
narrowLayout.addEventListener('change', sizeSettingsPanel);
$('reaction-zoom').onclick = () => {
  const enlarged = $('practice-content').classList.toggle('zoomed');
  $('reaction-zoom').setAttribute('aria-pressed', String(enlarged));
  $('reaction-zoom').textContent = enlarged ? 'Fit diagram' : 'Enlarge diagram';
};
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
reducedMotion.addEventListener('change', () => { if (cancelMorph && reducedMotion.matches) finishMorph(); });
buildChecklist();
selectionChanged();

window.matchMedia('(max-width: 600px)').addEventListener('change', () => {
  if (sheetBeta && dashboardView !== 'reactions') return;
  if (cancelMorph) finishMorph();
  else if (attempt && current) paintMechanism();
});
