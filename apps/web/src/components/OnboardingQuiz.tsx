import { createSignal, For, Show } from 'solid-js';
import { DIETARY_CULTURES, HEALTH_GOALS } from '@dailydish/shared';

const STEPS = ['Location', 'Dietary Culture', 'Dietary Restrictions', 'Household', 'Health Goals'];

const COMMON_RESTRICTIONS = ['vegetarian', 'vegan', 'gluten-free', 'dairy-free', 'nut-free', 'halal', 'kosher'];

export default function OnboardingQuiz() {
  const [step, setStep] = createSignal(0);
  const [location, setLocation] = createSignal('');
  const [dietaryCulture, setDietaryCulture] = createSignal('');
  const [restrictions, setRestrictions] = createSignal<string[]>([]);
  const [householdSize, setHouseholdSize] = createSignal(2);
  const [measurementSystem, setMeasurementSystem] = createSignal('metric');
  const [healthGoals, setHealthGoals] = createSignal('');
  const [macroTargets, setMacroTargets] = createSignal({ protein: 150, carbs: 200, fat: 60 });
  const [error, setError] = createSignal('');
  const [loading, setLoading] = createSignal(false);

  const validateStep = (currentStep: number): boolean => {
    switch (currentStep) {
      case 0:
        return location().length >= 2;
      case 1:
        return DIETARY_CULTURES.includes(dietaryCulture() as typeof DIETARY_CULTURES[number]);
      case 2:
        return true;
      case 3:
        return householdSize() >= 1 && householdSize() <= 20;
      case 4:
        return HEALTH_GOALS.includes(healthGoals() as typeof HEALTH_GOALS[number]);
      default:
        return false;
    }
  };

  const toggleRestriction = (r: string) => {
    const current = restrictions();
    if (current.includes(r)) {
      setRestrictions(current.filter(x => x !== r));
    } else {
      setRestrictions([...current, r]);
    }
  };

  const next = () => {
    if (validateStep(step())) {
      setStep(s => s + 1);
      setError('');
    } else {
      setError('Please complete this step before continuing');
    }
  };

  const back = () => {
    setStep(s => Math.max(0, s - 1));
    setError('');
  };

  const showMacros = () => healthGoals() === 'muscle-gain' || healthGoals() === 'weight-loss';

  const submit = async () => {
    if (!validateStep(step())) {
      setError('Please complete this step');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          location: location(),
          dietaryCulture: dietaryCulture(),
          dietaryRestrictions: restrictions(),
          householdSize: householdSize(),
          healthGoals: healthGoals(),
          macroTargets: showMacros() ? macroTargets() : null,
          measurementSystem: measurementSystem(),
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Submission failed');
      }

      window.location.href = '/dashboard?onboarding=success';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div class="quiz-container">
      <div class="progress-bar">
        <div class="progress-fill" style={{ width: `${((step() + 1) / STEPS.length) * 100}%` }} />
      </div>
      <div class="step-indicator">{step() + 1} / {STEPS.length}</div>

      <Show when={step() === 0}>
        <div class="step-content">
          <h2>Where are you located?</h2>
          <p>We'll use this to suggest seasonal ingredients and local recipes.</p>
          <input
            type="text"
            class="input"
            placeholder="e.g., New York, USA"
            value={location()}
            onInput={(e) => setLocation(e.currentTarget.value)}
          />
        </div>
      </Show>

      <Show when={step() === 1}>
        <div class="step-content">
          <h2>Dietary Culture</h2>
          <p>What cuisine influences your cooking?</p>
          <div class="radio-group">
            <For each={DIETARY_CULTURES}>
              {(culture) => (
                <label class="radio-option">
                  <input
                    type="radio"
                    name="dietaryCulture"
                    value={culture}
                    checked={dietaryCulture() === culture}
                    onChange={() => setDietaryCulture(culture)}
                  />
                  {culture}
                </label>
              )}
            </For>
          </div>
        </div>
      </Show>

      <Show when={step() === 2}>
        <div class="step-content">
          <h2>Dietary Restrictions</h2>
          <p>Select any that apply to you or your household.</p>
          <div class="checkbox-group">
            <For each={COMMON_RESTRICTIONS}>
              {(r) => (
                <label class="checkbox-option">
                  <input
                    type="checkbox"
                    checked={restrictions().includes(r)}
                    onChange={() => toggleRestriction(r)}
                  />
                  {r}
                </label>
              )}
            </For>
          </div>
        </div>
      </Show>

      <Show when={step() === 3}>
        <div class="step-content">
          <h2>Household</h2>
          <p>How many people are you cooking for?</p>
          <div class="input-row">
            <label>
              Household size
              <input
                type="number"
                min="1"
                max="20"
                value={householdSize()}
                onInput={(e) => setHouseholdSize(parseInt(e.currentTarget.value) || 1)}
              />
            </label>
            <label>
              Measurement system
              <select
                value={measurementSystem()}
                onChange={(e) => setMeasurementSystem(e.currentTarget.value)}
              >
                <option value="metric">Metric (kg, g, ml)</option>
                <option value="imperial">Imperial (lb, oz, cups)</option>
              </select>
            </label>
          </div>
        </div>
      </Show>

      <Show when={step() === 4}>
        <div class="step-content">
          <h2>Health Goals</h2>
          <p>What's your primary health goal?</p>
          <div class="radio-group">
            <For each={HEALTH_GOALS}>
              {(goal) => (
                <label class="radio-option">
                  <input
                    type="radio"
                    name="healthGoals"
                    value={goal}
                    checked={healthGoals() === goal}
                    onChange={() => setHealthGoals(goal)}
                  />
                  {goal.replace('-', ' ')}
                </label>
              )}
            </For>
          </div>

          <Show when={showMacros()}>
            <div class="macro-inputs">
              <h3>Daily Macro Targets (optional)</h3>
              <label>
                Protein (g)
                <input
                  type="number"
                  value={macroTargets().protein}
                  onInput={(e) => setMacroTargets({ ...macroTargets(), protein: parseInt(e.currentTarget.value) || 0 })}
                />
              </label>
              <label>
                Carbs (g)
                <input
                  type="number"
                  value={macroTargets().carbs}
                  onInput={(e) => setMacroTargets({ ...macroTargets(), carbs: parseInt(e.currentTarget.value) || 0 })}
                />
              </label>
              <label>
                Fat (g)
                <input
                  type="number"
                  value={macroTargets().fat}
                  onInput={(e) => setMacroTargets({ ...macroTargets(), fat: parseInt(e.currentTarget.value) || 0 })}
                />
              </label>
            </div>
          </Show>
        </div>
      </Show>

      <Show when={error()}>
        <div class="error-message">{error()}</div>
      </Show>

      <div class="button-row">
        <Show when={step() > 0}>
          <button class="btn-secondary" onClick={back} disabled={loading()}>Back</button>
        </Show>
        <Show when={step() < STEPS.length - 1}>
          <button class="btn-primary" onClick={next}>Next</button>
        </Show>
        <Show when={step() === STEPS.length - 1}>
          <button class="btn-primary" onClick={submit} disabled={loading()}>
            {loading() ? 'Submitting...' : 'Get Started'}
          </button>
        </Show>
      </div>
    </div>
  );
}
