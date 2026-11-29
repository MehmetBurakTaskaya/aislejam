import type { SimConfig } from '../sim';

interface SliderSpec {
  key: keyof SimConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  /** Sliders for shares work in percent while the config stores 0..1. */
  percent?: boolean;
  format: (value: number) => string;
  hint?: string;
}

interface Group {
  title: string;
  sliders: SliderSpec[];
}

const seconds = (value: number) => `${value % 1 ? value.toFixed(1) : value} s`;
const percent = (value: number) => `${value}%`;

const GROUPS: Group[] = [
  {
    title: 'Cabin',
    sliders: [
      { key: 'rows', label: 'Rows', min: 10, max: 40, step: 1, format: String },
      {
        key: 'zones',
        label: 'Boarding zones',
        min: 2,
        max: 10,
        step: 1,
        format: String,
        hint: 'Used by the zoned methods only.',
      },
    ],
  },
  {
    title: 'Luggage',
    sliders: [
      {
        key: 'carryOnShare',
        label: 'Passengers with a carry-on',
        min: 0,
        max: 100,
        step: 5,
        percent: true,
        format: percent,
      },
      { key: 'stowMean', label: 'Time to stow a bag', min: 0, max: 30, step: 0.5, format: seconds },
      {
        key: 'stowSpread',
        label: 'Spread of stow time',
        min: 0,
        max: 15,
        step: 0.5,
        format: (v) => `± ${seconds(v)}`,
      },
    ],
  },
  {
    title: 'Movement',
    sliders: [
      {
        key: 'walkSpeed',
        label: 'Walking speed',
        min: 0.4,
        max: 2,
        step: 0.1,
        format: (v) => `${v.toFixed(1)} rows/s`,
      },
      {
        key: 'shufflePenalty',
        label: 'Getting past a seated neighbour',
        min: 0,
        max: 20,
        step: 0.5,
        format: seconds,
        hint: 'Per person already sitting between the aisle and the seat.',
      },
    ],
  },
  {
    title: 'People',
    sliders: [
      {
        key: 'ignoreShare',
        label: 'Ignore their boarding group',
        min: 0,
        max: 100,
        step: 5,
        percent: true,
        format: percent,
      },
      {
        key: 'groupShare',
        label: 'Travel in a party',
        min: 0,
        max: 80,
        step: 5,
        percent: true,
        format: percent,
        hint: 'Parties sit together and board as one unit.',
      },
    ],
  },
];

export interface SettingsPanel {
  /** Pushes a config into the inputs, for restores from the URL and resets. */
  sync(config: SimConfig): void;
}

export function buildSettings(
  root: HTMLElement,
  initial: SimConfig,
  onChange: (patch: Partial<SimConfig>) => void,
): SettingsPanel {
  const syncers: Array<(config: SimConfig) => void> = [];

  for (const group of GROUPS) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = group.title;
    fieldset.append(legend);

    if (group.title === 'Cabin') {
      const wrap = document.createElement('div');
      wrap.className = 'segmented';
      wrap.setAttribute('role', 'radiogroup');
      wrap.setAttribute('aria-label', 'Seat layout');
      const radios = [3, 2].map((perSide) => {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'layout';
        input.value = String(perSide);
        input.addEventListener('change', () => onChange({ seatsPerSide: perSide }));
        const text = document.createElement('span');
        text.textContent = `${perSide}+${perSide}`;
        label.append(input, text);
        wrap.append(label);
        return input;
      });
      const row = document.createElement('div');
      row.className = 'field field-inline';
      const name = document.createElement('span');
      name.className = 'field-label';
      name.textContent = 'Seat layout';
      row.append(name, wrap);
      fieldset.append(row);
      syncers.push((config) => {
        for (const radio of radios) radio.checked = Number(radio.value) === config.seatsPerSide;
      });
    }

    for (const spec of group.sliders) {
      const scale = spec.percent ? 100 : 1;
      const id = `setting-${spec.key}`;

      const field = document.createElement('div');
      field.className = 'field';

      const label = document.createElement('label');
      label.className = 'field-label';
      label.htmlFor = id;
      label.textContent = spec.label;

      const output = document.createElement('output');
      output.htmlFor = id;

      const input = document.createElement('input');
      input.type = 'range';
      input.id = id;
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = String(spec.step);

      const paint = () => {
        const value = Number(input.value);
        output.textContent = spec.format(value);
        const fill = ((value - spec.min) / (spec.max - spec.min)) * 100;
        input.style.setProperty('--fill', `${fill}%`);
      };
      input.addEventListener('input', () => {
        paint();
        onChange({ [spec.key]: Number(input.value) / scale });
      });

      field.append(label, output, input);
      if (spec.hint) {
        const hint = document.createElement('p');
        hint.className = 'field-hint';
        hint.textContent = spec.hint;
        field.append(hint);
      }
      fieldset.append(field);

      syncers.push((config) => {
        input.value = String(Math.round((config[spec.key] as number) * scale * 100) / 100);
        paint();
      });
    }
    root.append(fieldset);
  }

  const panel: SettingsPanel = {
    sync(config) {
      for (const sync of syncers) sync(config);
    },
  };
  panel.sync(initial);
  return panel;
}
