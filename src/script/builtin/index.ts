/** Indicators written in Kandle Script that the Indicators dialog lists next to the chart engine's own. */
import allInOneToolkit from './allInOneToolkit.pine?raw';
import structureMomentum from './structureMomentum.pine?raw';
import zoneRetestOscillator from './zoneRetestOscillator.pine?raw';
import type { PaneKind } from '../../store/layout';

export interface ScriptIndicatorDef {
  /** Same as the script's title. */
  name: string;
  label: string;
  pane: PaneKind;
  source: string;
}

export const SCRIPT_INDICATORS: readonly ScriptIndicatorDef[] = [
  { name: 'Structure + Momentum', label: 'BOS / CHoCH readings', pane: 'main', source: structureMomentum },
  { name: 'Zone Retest Oscillator', label: 'WaveTrend + Ultimate RSI', pane: 'sub', source: zoneRetestOscillator },
  { name: 'All-in-One Toolkit', label: 'Graded signals + money flow', pane: 'main', source: allInOneToolkit },
];
