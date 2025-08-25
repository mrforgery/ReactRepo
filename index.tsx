/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI, Type } from '@google/genai';
import { Chart, DoughnutController, ArcElement, Tooltip, Legend } from 'chart.js/auto';

// --- TYPE DEFINITIONS ---
type GameType = 'standard' | 'pick3' | 'pick4' | 'derby';

interface PrizeTier {
    match: number[] | number; // [mainMatch, extraMatch] or just mainMatch
    prize: string;
    value: number;
    isJackpot?: boolean;
    playType?: 'straight' | 'box'; // For daily games
}

interface HistoricalDraw {
    date: string; // YYYY-MM-DD
    numbers: number[];
}

interface LotteryGame {
  name: string;
  type: GameType;
  cost: number;
  jackpot: number;
  pool: Record<string, { count: number; max: number; name?: string }>;
  schedule: number[]; // 0 = Sunday, 1 = Monday, etc.
  historicalData: HistoricalDraw[];
  prizes: PrizeTier[];
}

interface SavedPick {
    id: number;
    gameKey: string;
    numbers: number[];
    drawDate: string; // ISO string
    algorithm: string;
    confidence: number;
    isAuto?: boolean;
    winnings?: {
        prize: string;
        value: number;
        matchedNumbers?: number[];
    };
}

interface GeneratedTicket {
    numbers: number[];
    confidence: number;
}

interface AppState {
    savedPicks: SavedPick[];
    settings: {
        autoPilotEnabled: boolean;
        enabledAlgorithms: Record<string, boolean>;
        lastAutoPilotRun: string | null;
    };
}

// --- CONSTANTS ---
const API_KEY = process.env.API_KEY;

// NOTE: This is a static, representative dataset for a real-world application.
// In a production environment, this would be fetched from a live API.
const HISTORICAL_DATA: Record<string, HistoricalDraw[]> = {
    powerball: [ { date: "2024-07-27", numbers: [3, 16, 22, 49, 57, 18] }, { date: "2024-07-24", numbers: [7, 29, 36, 41, 43, 5] }, { date: "2024-07-22", numbers: [1, 9, 30, 33, 68, 11] }, { date: "2024-07-20", numbers: [20, 22, 26, 28, 63, 1] }, { date: "2024-07-17", numbers: [5, 25, 38, 52, 67, 4] }, { date: "2024-07-15", numbers: [9, 11, 27, 59, 66, 19] }, { date: "2024-07-13", numbers: [3, 7, 21, 31, 37, 11] }, { date: "2024-07-10", numbers: [12, 26, 36, 47, 69, 18] }, { date: "2024-07-08", numbers: [1, 15, 21, 28, 48, 2] }, { date: "2024-07-06", numbers: [10, 33, 41, 47, 56, 10] }, ],
    megaMillions: [ { date: "2024-07-26", numbers: [1, 12, 17, 38, 40, 1] }, { date: "2024-07-23", numbers: [15, 23, 37, 44, 67, 18] }, { date: "2024-07-19", numbers: [10, 13, 32, 40, 51, 15] }, { date: "2024-07-16", numbers: [3, 20, 46, 59, 63, 13] }, { date: "2024-07-12", numbers: [15, 19, 20, 61, 70, 9] }, { date: "2024-07-09", numbers: [1, 25, 26, 31, 65, 2] }, { date: "2024-07-05", numbers: [10, 18, 40, 51, 69, 25] }, { date: "2024-07-02", numbers: [4, 5, 10, 28, 32, 21] }, ],
    superLotto: [ { date: "2024-07-27", numbers: [6, 11, 22, 33, 41, 19] }, { date: "2024-07-24", numbers: [1, 15, 18, 21, 39, 2] }, { date: "2024-07-20", numbers: [12, 13, 31, 33, 40, 5] }, { date: "2024-07-17", numbers: [5, 12, 23, 31, 45, 14] }, { date: "2024-07-13", numbers: [3, 17, 22, 38, 41, 26] }, { date: "2024-07-10", numbers: [8, 11, 23, 34, 47, 5] }, { date: "2024-07-06", numbers: [1, 9, 19, 29, 39, 19] }, ],
    fantasy5: [ { date: "2024-07-27", numbers: [3, 9, 15, 22, 38] }, { date: "2024-07-26", numbers: [5, 11, 18, 27, 34] }, { date: "2024-07-25", numbers: [1, 2, 13, 20, 24] }, { date: "2024-07-24", numbers: [8, 16, 26, 30, 31] }, { date: "2024-07-23", numbers: [4, 7, 19, 23, 37] }, { date: "2024-07-22", numbers: [6, 10, 14, 21, 36] }, { date: "2024-07-21", numbers: [1, 5, 12, 25, 33] }, ],
    daily3: [ { date: "2024-07-27", numbers: [1, 9, 5] }, { date: "2024-07-26", numbers: [8, 2, 4] }, { date: "2024-07-25", numbers: [3, 3, 0] }, { date: "2024-07-24", numbers: [7, 1, 6] }, ],
    daily4: [ { date: "2024-07-27", numbers: [4, 0, 8, 2] }, { date: "2024-07-26", numbers: [9, 5, 5, 1] }, { date: "2024-07-25", numbers: [2, 7, 3, 3] }, { date: "2024-07-24", numbers: [0, 6, 1, 9] }, ],
    dailyDerby: [ { date: "2024-07-27", numbers: [3, 8, 1] }, { date: "2024-07-26", numbers: [12, 5, 2] }, { date: "2024-07-25", numbers: [1, 10, 7] }, { date: "2024-07-24", numbers: [9, 4, 11] }, ]
};

const LOTTERY_GAMES: Record<string, LotteryGame> = {
  powerball: { name: 'Powerball', type: 'standard', cost: 2, jackpot: 45_000_000, pool: { main: { count: 5, max: 69 }, extra: { count: 1, max: 26, name: 'Powerball' } }, schedule: [1, 3, 6], historicalData: HISTORICAL_DATA.powerball, prizes: [ { match: [5, 1], prize: 'Jackpot!', value: 45_000_000, isJackpot: true }, { match: [5, 0], prize: '$1,000,000', value: 1_000_000 }, { match: [4, 1], prize: '$50,000', value: 50_000 }, { match: [4, 0], prize: '$100', value: 100 }, { match: [3, 1], prize: '$100', value: 100 }, { match: [3, 0], prize: '$7', value: 7 }, { match: [2, 1], prize: '$7', value: 7 }, { match: [1, 1], prize: '$4', value: 4 }, { match: [0, 1], prize: '$4', value: 4 } ] },
  megaMillions: { name: 'Mega Millions', type: 'standard', cost: 2, jackpot: 20_000_000, pool: { main: { count: 5, max: 70 }, extra: { count: 1, max: 25, name: 'Mega Ball' } }, schedule: [2, 5], historicalData: HISTORICAL_DATA.megaMillions, prizes: [ { match: [5, 1], prize: 'Jackpot!', value: 20_000_000, isJackpot: true }, { match: [5, 0], prize: '$1,000,000', value: 1_000_000 }, { match: [4, 1], prize: '$10,000', value: 10_000 }, { match: [4, 0], prize: '$500', value: 500 }, { match: [3, 1], prize: '$200', value: 200 }, { match: [3, 0], prize: '$10', value: 10 }, { match: [2, 1], prize: '$10', value: 10 }, { match: [1, 1], prize: '$4', value: 4 }, { match: [0, 1], prize: '$2', value: 2 } ] },
  superLotto: { name: 'SuperLotto Plus', type: 'standard', cost: 1, jackpot: 7_000_000, pool: { main: { count: 5, max: 47 }, extra: { count: 1, max: 27, name: 'Mega Ball' } }, schedule: [3, 6], historicalData: HISTORICAL_DATA.superLotto, prizes: [ { match: [5, 1], prize: 'Jackpot!', value: 7_000_000, isJackpot: true }, { match: [5, 0], prize: '$20,000', value: 20_000 }, { match: [4, 1], prize: '$2,000', value: 2_000 }, { match: [4, 0], prize: '$100', value: 100 }, { match: [3, 1], prize: '$50', value: 50 }, { match: [3, 0], prize: '$5', value: 5 }, { match: [2, 1], prize: '$10', value: 10 }, { match: [1, 1], prize: '$2', value: 2 }, { match: [0, 1], prize: '$1', value: 1 } ] },
  fantasy5: { name: 'Fantasy 5', type: 'standard', cost: 1, jackpot: 75_000, pool: { main: { count: 5, max: 39 } }, schedule: [0, 1, 2, 3, 4, 5, 6], historicalData: HISTORICAL_DATA.fantasy5, prizes: [ { match: 5, prize: 'Jackpot!', value: 75_000, isJackpot: true }, { match: 4, prize: '$500', value: 500 }, { match: 3, prize: '$15', value: 15 }, { match: 2, prize: 'Free Play', value: 1 } ] },
  daily3: { name: 'Daily 3', type: 'pick3', cost: 1, jackpot: 500, pool: { main: { count: 3, max: 9 } }, schedule: [0,1,2,3,4,5,6], historicalData: HISTORICAL_DATA.daily3, prizes: [ { match: 3, prize: 'Straight', value: 500, playType: 'straight' } ] },
  daily4: { name: 'Daily 4', type: 'pick4', cost: 1, jackpot: 5000, pool: { main: { count: 4, max: 9 } }, schedule: [0,1,2,3,4,5,6], historicalData: HISTORICAL_DATA.daily4, prizes: [ { match: 4, prize: 'Straight', value: 5000, playType: 'straight' } ] },
  dailyDerby: { name: 'Daily Derby', type: 'derby', cost: 2, jackpot: 1000, pool: { first: { count: 1, max: 12 }, second: { count: 1, max: 12 }, third: { count: 1, max: 12 } }, schedule: [0,1,2,3,4,5,6], historicalData: HISTORICAL_DATA.dailyDerby, prizes: [ { match: 3, prize: 'Trifecta', value: 1000 } ] }
};

const ALGORITHMS: Record<string, { name: string; description: string; type: string }> = {
    'frequency': { name: 'Frequency Analysis', description: 'Analyzes number frequencies in past drawings.', type: 'Statistical' }, 'markov-chain': { name: 'Markov Chain', description: 'Predicts number sequences based on probability transitions.', type: 'Statistical' }, 'linear-regression': { name: 'Linear Regression', description: 'Identifies trends and patterns in historical data.', type: 'Statistical' }, 'hot-cold': { name: 'Hot/Cold Number Analysis', description: 'Identifies frequently/infrequently drawn numbers.', type: 'Statistical' }, 'pairing': { name: 'Number Pairing', description: 'Analyzes frequency of number pairs in past drawings.', type: 'Statistical' }, 'monte-carlo': { name: 'Monte Carlo Simulation', description: 'Runs multiple scenarios to predict likely outcomes.', type: 'Statistical' }, 'decision-tree': { name: 'Decision Tree', description: 'Classifies numbers based on features like odd/even, high/low.', type: 'Machine Learning' }, 'random-forest': { name: 'Random Forest', description: 'Combines multiple decision trees for robust predictions.', type: 'Machine Learning' }, 'neural-network': { name: 'Neural Network', description: 'Mimics human brain patterns to recognize complex number relationships.', type: 'Machine Learning' }, 'genetic': { name: 'Genetic Algorithm', description: 'Evolves predictions through iterative selection and mutation.', type: 'Machine Learning' }, 'boosting': { name: 'ML Boosting', description: 'Boosts prediction accuracy through machine learning.', type: 'Machine Learning' }, 'gradient-boosting': { name: 'Gradient Boosting', description: 'Boosts prediction accuracy through gradient boosting.', type: 'Machine Learning' }, 'stacking': { name: 'Stacking', description: 'Stacks multiple algorithms for improved predictions.', type: 'Machine Learning' }, 'bagging': { name: 'Bagging', description: 'Bags multiple algorithms for reduced overfitting.', type: 'Machine Learning' }, 'adaboost': { name: 'AdaBoost', description: 'Boosts prediction accuracy through adaptive boosting.', type: 'Machine Learning' }, 'xgboost': { name: 'XGBoost', description: 'Boosts prediction accuracy through extreme gradient boosting.', type: 'Machine Learning' }, 'ink-factor': { name: 'Ball Ink Factor', description: 'Accounts for heavier balls with more ink affecting randomness.', type: 'Physical Factor' }, 'friction': { name: 'Ball Friction', description: 'Considers wear and tear reducing individual ball weights over time.', type: 'Physical Factor' }, 'handling': { name: 'Ball Handling', description: 'Analyzes effects of human handling on ball weights and surfaces.', type: 'Physical Factor' }, 'environmental': { name: 'Environmental Factor', description: 'Accounts for temperature, humidity, and air pressure effects.', type: 'Physical Factor' }, 'vibration': { name: 'Vibration Analysis', description: 'Studies vibrations in drawing machines affecting ball movement.', type: 'Physical Factor' }, 'chaos-theory': { name: 'Chaos Theory', description: 'Applies chaos theory principles to predict seemingly random outcomes.', type: 'Physical Factor' }, 'vortex': { name: 'Vortex Analysis', description: 'Examines drawing machine vortex effects on ball selection.', type: 'Physical Factor' }, 'thermal-imaging': { name: 'Thermal Imaging', description: 'Analyzes temperature variations in machines and balls.', type: 'Physical Factor' }, 'acoustic': { name: 'Acoustic Analysis', description: 'Studies sound patterns during drawings.', type: 'Physical Factor' }, 'emf': { name: 'Electromagnetic Field Analysis', description: 'Measures EMF effects on machine and balls.', type: 'Physical Factor' }, 'lottobaws-eye': { name: 'LottoBaws Eye™', description: 'Secretly analyzes drawing machine optics and lighting effects.', type: 'Proprietary' }, 'bawsfactor': { name: 'BawsFactor™', description: 'Privately developed formula incorporating unknown variables.', type: 'Proprietary' }, 'drawmod': { name: 'DrawMod™', description: 'Internally created model modifying predictions based on drawing mods.', type: 'Proprietary' }, 'numshield': { name: 'NumShield™', description: 'Confidentially protects predictions from reverse engineering.', type: 'Proprietary' }, 'bawsspectrum': { name: 'BawsSpectrum™', description: 'Privately analyzes electromagnetic spectrum effects.', type: 'Proprietary' },
};

class LotteryApp {
  private ai: GoogleGenAI;
  private charts: { [key: string]: Chart | null } = {};
  private state: AppState;
  private autoPilotInterval: number | null = null;
  private activeTab: string = Object.keys(LOTTERY_GAMES)[0];
  
  // DOM Elements
  private mainTabsContainer: HTMLElement;
  private mainContentArea: HTMLElement;
  private toastContainer: HTMLElement;
  private masterAutopilotSwitch: HTMLInputElement;
  private generateAllBtn: HTMLButtonElement;
  private settingsBtn: HTMLButtonElement;
  private settingsModalOverlay: HTMLDivElement;
  private settingsCloseBtn: HTMLButtonElement;
  private settingsSaveBtn: HTMLButtonElement;
  private algorithmSettingsContainer: HTMLDivElement;
  private modalOverlay: HTMLDivElement;
  private modalGameName: HTMLHeadingElement;
  private modalDrawDate: HTMLParagraphElement;
  private modalWinningNumbers: HTMLDivElement;
  private modalResults: HTMLDivElement;
  private modalCloseBtn: HTMLButtonElement;

  constructor() {
    if (!API_KEY) throw new Error('API_KEY environment variable not set.');
    this.ai = new GoogleGenAI({ apiKey: API_KEY });
    this.loadState();
    this.loadElements();
    Chart.register(DoughnutController, ArcElement, Tooltip, Legend);
  }

  public initialize(): void {
    this.renderGameTabs();
    this.addEventListeners();
    this.startAutoPilotTimer();
    this.renderActiveTabContent();
    this.masterAutopilotSwitch.checked = this.state.settings.autoPilotEnabled;
  }
  
  private loadElements(): void {
      this.mainTabsContainer = document.getElementById('main-tabs') as HTMLElement;
      this.mainContentArea = document.getElementById('main-content-area') as HTMLElement;
      this.toastContainer = document.getElementById('toast-container') as HTMLElement;
      this.masterAutopilotSwitch = document.getElementById('master-autopilot-switch') as HTMLInputElement;
      this.generateAllBtn = document.getElementById('generate-all-btn') as HTMLButtonElement;
      this.settingsBtn = document.getElementById('settings-btn') as HTMLButtonElement;
      this.settingsModalOverlay = document.getElementById('settings-modal-overlay') as HTMLDivElement;
      this.settingsCloseBtn = document.getElementById('settings-close-btn') as HTMLButtonElement;
      this.settingsSaveBtn = document.getElementById('settings-save-btn') as HTMLButtonElement;
      this.algorithmSettingsContainer = document.getElementById('algorithm-settings-container') as HTMLDivElement;
      this.modalOverlay = document.getElementById('drawing-modal-overlay') as HTMLDivElement;
      this.modalGameName = document.getElementById('modal-game-name') as HTMLHeadingElement;
      this.modalDrawDate = document.getElementById('modal-draw-date') as HTMLParagraphElement;
      this.modalWinningNumbers = document.getElementById('modal-winning-numbers') as HTMLDivElement;
      this.modalResults = document.getElementById('modal-results') as HTMLDivElement;
      this.modalCloseBtn = document.getElementById('modal-close-btn') as HTMLButtonElement;
  }
  
  private addEventListeners(): void {
      this.masterAutopilotSwitch.addEventListener('change', (e) => this.handleAutopilotToggle((e.target as HTMLInputElement).checked));
      this.settingsBtn.addEventListener('click', () => this.openSettingsModal());
      this.settingsCloseBtn.addEventListener('click', () => this.settingsModalOverlay.classList.remove('visible'));
      this.settingsSaveBtn.addEventListener('click', () => this.handleSaveSettings());
      this.generateAllBtn.addEventListener('click', () => this.handleGenerateAll());
      this.modalCloseBtn.addEventListener('click', () => this.modalOverlay.classList.remove('visible'));
      this.modalOverlay.addEventListener('click', (e) => { if(e.target === this.modalOverlay) this.modalOverlay.classList.remove('visible') });
  }

  // --- STATE MANAGEMENT ---
  private saveState(): void {
      localStorage.setItem('lottoBawsState', JSON.stringify(this.state));
  }
  
  private loadState(): void {
      const savedState = localStorage.getItem('lottoBawsState');
      const defaultState: AppState = {
          savedPicks: [],
          settings: {
              autoPilotEnabled: false,
              enabledAlgorithms: Object.keys(ALGORITHMS).reduce((acc, key) => ({ ...acc, [key]: true }), {}),
              lastAutoPilotRun: null
          }
      };
      if (savedState) {
          this.state = JSON.parse(savedState);
          // Ensure all algorithms are present in settings after an update
          for (const key in ALGORITHMS) {
              if (this.state.settings.enabledAlgorithms[key] === undefined) {
                  this.state.settings.enabledAlgorithms[key] = true;
              }
          }
      } else {
          this.state = defaultState;
      }
  }

  // --- DYNAMIC UI RENDERING ---
  private renderGameTabs(): void {
      const gameTabsHtml = Object.keys(LOTTERY_GAMES).map(gameKey => {
          const game = LOTTERY_GAMES[gameKey];
          return `<button class="tab-btn" data-tab="${gameKey}">${game.name}</button>`;
      }).join('');
      
      const staticTabs = this.mainTabsContainer.innerHTML;
      this.mainTabsContainer.innerHTML = gameTabsHtml + staticTabs;
      
      this.mainTabsContainer.querySelectorAll('.tab-btn').forEach(tab => {
         tab.addEventListener('click', () => this.handleTabSwitch((tab as HTMLElement).dataset.tab!));
      });

      this.updateActiveTabHighlight();
  }
  
  private handleTabSwitch(tabKey: string): void {
      this.activeTab = tabKey;
      this.renderActiveTabContent();
  }

  private updateActiveTabHighlight(): void {
      this.mainTabsContainer.querySelectorAll('.tab-btn').forEach(tab => {
          tab.classList.toggle('active', (tab as HTMLElement).dataset.tab === this.activeTab);
      });
  }
  
  private renderActiveTabContent(): void {
      this.updateActiveTabHighlight();
      if (LOTTERY_GAMES[this.activeTab]) {
          this.renderGameDashboard(this.activeTab);
      } else if (this.activeTab === 'all-picks') {
          this.renderAllPicksDashboard();
      } else if (this.activeTab === 'global-stats') {
          this.renderGlobalStatsDashboard();
      } else if (this.activeTab === 'autopilot-dashboard') {
          this.renderAutoPilotDashboard();
      }
  }
  
  private renderGameDashboard(gameKey: string): void {
      const game = LOTTERY_GAMES[gameKey];
      const dashboardHtml = `
      <div id="${gameKey}-tab" class="tab-content active game-dashboard">
          <div class="config-and-system">
              <div class="card">
                  <h2><i class="fa-solid fa-sliders"></i> Configuration</h2>
                  <div class="game-info-panel">
                    <div class="info-item"><span>Starting Jackpot</span><strong id="game-jackpot">$${game.jackpot.toLocaleString()}</strong></div>
                    <div class="info-item"><span>Next Draw</span><strong id="game-next-draw"></strong></div>
                  </div>
                  <div class="form-group">
                      <label for="generation-algorithm">Generation Algorithm</label>
                      <select id="generation-algorithm"></select>
                      <div id="algorithm-description"></div>
                  </div>
                  <div class="form-group">
                      <label for="ticket-count-display">Number of Tickets (Default: 1)</label>
                       <div class="ticket-stepper">
                          <button class="stepper-btn" id="stepper-minus">-</button>
                          <div id="ticket-count-display">1</div>
                          <button class="stepper-btn" id="stepper-plus">+</button>
                       </div>
                  </div>
                  <button id="generate-btn"><span class="btn-text"><i class="fa-solid fa-wand-magic-sparkles"></i> Generate Pick(s)</span><div class="spinner" style="display: none;"></div></button>
              </div>
              <div class="card">
                  <h3><i class="fa-solid fa-star-shooting"></i> Top Historical Algorithms</h3>
                  <div id="top-algorithms-list" class="top-algorithms-list"></div>
              </div>
          </div>
          <div class="main-panel">
              <div class="card">
                <div class="picks-header">
                  <h2><i class="fa-solid fa-ticket"></i> AI Generated Picks</h2>
                  <div class="picks-actions">
                    <button id="check-wins-btn" class="action-btn-secondary"><span class="btn-text"><i class="fa-solid fa-check-double"></i> Check For Wins</span><div class="spinner" style="display: none;"></div></button>
                  </div>
                </div>
                <div id="results-area" class="results-area"></div>
              </div>
              <div class="card" id="ai-insights-panel" style="display: none;">
                <h3><i class="fa-solid fa-lightbulb-on"></i> AI Insights</h3>
                <div id="ai-insights-content" class="ai-insights-content"></div>
              </div>
              <div class="card">
                  <h2><i class="fa-solid fa-chart-line"></i> ${game.name} Performance</h2>
                  <div id="stats-content-game"></div>
              </div>
              <div class="card">
                  <h2><i class="fa-solid fa-calendar-days"></i> Historical Drawings</h2>
                  <div class="data-table-container" id="history-table-container"></div>
              </div>
          </div>
      </div>
      `;
      this.mainContentArea.innerHTML = dashboardHtml;
      
      // --- Wire up new elements ---
      const generateBtn = document.getElementById('generate-btn') as HTMLButtonElement;
      generateBtn.addEventListener('click', () => this.handleGenerate(gameKey));
      
      const checkWinsBtn = document.getElementById('check-wins-btn') as HTMLButtonElement;
      checkWinsBtn.addEventListener('click', () => this.checkForRealWins(false));
      
      const stepperMinus = document.getElementById('stepper-minus') as HTMLButtonElement;
      const stepperPlus = document.getElementById('stepper-plus') as HTMLButtonElement;
      const ticketDisplay = document.getElementById('ticket-count-display') as HTMLDivElement;
      
      let ticketCount = 1;
      const updateStepper = () => ticketDisplay.textContent = String(ticketCount);
      stepperMinus.onclick = () => { if(ticketCount > 1) ticketCount--; updateStepper(); };
      stepperPlus.onclick = () => { if(ticketCount < 20) ticketCount++; updateStepper(); };
      
      this.populateAlgorithmSelect();
      this.updateAlgorithmDescription();
      this.renderTopHistoricalAlgorithms(gameKey);
      this.updateGameInfoPanel(gameKey);
      this.renderGameStatistics(gameKey);
      this.renderHistoryTable(gameKey);
      this.renderPlaceholder(document.getElementById('results-area') as HTMLElement, 'Your generated picks will appear here.');
  }
  
  private renderAllPicksDashboard(): void {
     const html = `<div id="all-picks-tab" class="tab-content active">
        <div class="card">
            <div class="picks-header">
              <h2><i class="fa-solid fa-ticket-simple"></i> All My Saved Picks</h2>
              <div class="picks-actions">
                  <button id="check-wins-btn" class="action-btn-secondary"><span class="btn-text"><i class="fa-solid fa-check-double"></i> Check All For Wins</span><div class="spinner" style="display: none;"></div></button>
                  <button id="clear-history-btn" class="action-btn-secondary"><i class="fa-solid fa-broom"></i> Clear History</button>
              </div>
            </div>
            <div id="my-picks-list"></div>
        </div>
     </div>`;
     this.mainContentArea.innerHTML = html;
     this.renderMyPicks();
     
     const checkWinsBtn = document.getElementById('check-wins-btn') as HTMLButtonElement;
     checkWinsBtn.addEventListener('click', () => this.checkForRealWins(false));
     const clearHistoryBtn = document.getElementById('clear-history-btn') as HTMLButtonElement;
     clearHistoryBtn.addEventListener('click', () => this.handleClearHistory());
  }

  private renderGlobalStatsDashboard(): void {
      const html = `<div id="global-stats-tab" class="tab-content active">
        <div class="card">
            <h2><i class="fa-solid fa-chart-pie"></i> Overall Performance</h2>
            <div id="stats-content-global"></div>
        </div>
      </div>`;
      this.mainContentArea.innerHTML = html;
      this.renderStatistics(document.getElementById('stats-content-global') as HTMLElement);
  }
  
  private renderAutoPilotDashboard(): void {
      const html = `<div id="autopilot-dashboard-tab" class="tab-content active">
          <div class="card">
              <h2><i class="fa-solid fa-robot"></i> Auto-Pilot Performance</h2>
              <div id="stats-content-autopilot"></div>
          </div>
      </div>`;
      this.mainContentArea.innerHTML = html;
      const autoPicks = this.state.savedPicks.filter(p => p.isAuto);
      this.renderStatistics(document.getElementById('stats-content-autopilot') as HTMLElement, autoPicks);
  }

  // --- FEATURE HANDLERS & LOGIC ---
  private async handleAutopilotToggle(isEnabled: boolean): Promise<void> {
      this.state.settings.autoPilotEnabled = isEnabled;
      this.saveState();
      if(isEnabled) {
          try {
              const permission = await Notification.requestPermission();
              if (permission === 'granted') {
                   this.showToast('Auto-Pilot Mode Activated!', 'success');
                   this.runAutoPilotCycle(); // Run one cycle immediately
              } else {
                   this.showToast('Please enable notifications for Auto-Pilot alerts.', 'info');
              }
          } catch(e) {
              this.showToast('Notifications not supported on this browser.', 'info');
          }
      } else {
          this.showToast('Auto-Pilot Mode Deactivated.', 'info');
      }
  }

  private openSettingsModal(): void {
      this.algorithmSettingsContainer.innerHTML = '';
      const enabledAlgos = this.state.settings.enabledAlgorithms;
      for (const key in ALGORITHMS) {
          const algo = ALGORITHMS[key];
          const item = document.createElement('div');
          item.className = 'setting-item';
          item.innerHTML = `<span>${algo.name}</span>
            <label class="switch">
              <input type="checkbox" data-alg-key="${key}" ${enabledAlgos[key] ? 'checked' : ''}>
              <span class="slider round"></span>
            </label>`;
          this.algorithmSettingsContainer.appendChild(item);
      }
      this.settingsModalOverlay.classList.add('visible');
  }

  private handleSaveSettings(): void {
      this.algorithmSettingsContainer.querySelectorAll('input[type="checkbox"]').forEach(checkbox => {
          const input = checkbox as HTMLInputElement;
          const key = input.dataset.algKey!;
          this.state.settings.enabledAlgorithms[key] = input.checked;
      });
      this.saveState();
      this.showToast('Settings saved successfully!', 'success');
      this.settingsModalOverlay.classList.remove('visible');
      // Re-render current view to update algorithm dropdown, etc.
      this.renderActiveTabContent();
  }
  
  private async handleGenerateAll(): Promise<void> {
      this.setLoading(this.generateAllBtn, true);
      this.showToast(`Generating picks for all ${Object.keys(LOTTERY_GAMES).length} games...`, 'info');
      
      for (const gameKey in LOTTERY_GAMES) {
          try {
              const game = LOTTERY_GAMES[gameKey];
              const algorithmKey = this.getBestAlgorithm(gameKey);
              const tickets = await this.generateWithAI(gameKey, game, 1, algorithmKey);
              if (tickets.length > 0) {
                  this.handleSavePick(gameKey, tickets[0], algorithmKey, false);
              }
          } catch(e) {
              console.error(`Failed to generate for ${gameKey}:`, e);
              this.showToast(`Generation failed for ${LOTTERY_GAMES[gameKey].name}.`, 'info');
          }
      }
      
      this.showToast('Finished generating all picks!', 'success');
      this.setLoading(this.generateAllBtn, false);
      if (this.activeTab === 'all-picks') {
          this.renderMyPicks();
      }
  }
  
  private handleClearHistory(): void {
       const pendingPicks = this.state.savedPicks.filter(p => !p.winnings);
       const clearedCount = this.state.savedPicks.length - pendingPicks.length;
       if (clearedCount > 0) {
           this.state.savedPicks = pendingPicks;
           this.saveState();
           this.renderMyPicks();
           this.showToast(`Cleared ${clearedCount} old pick(s).`, 'success');
       } else {
           this.showToast('No old picks to clear.', 'info');
       }
  }

  private populateAlgorithmSelect(): void {
    const select = document.getElementById('generation-algorithm') as HTMLSelectElement;
    if (!select) return;
    select.innerHTML = ''; // Clear previous
    const autoOption = document.createElement('option');
    autoOption.value = 'auto'; autoOption.textContent = '🤖 Auto-Select Best Algorithm';
    select.appendChild(autoOption);
    
    const groupedAlgorithms: Record<string, [string, string][]> = {};
    for (const key in ALGORITHMS) {
        if (!this.state.settings.enabledAlgorithms[key]) continue; // Skip disabled algorithms
        const alg = ALGORITHMS[key];
        if (!groupedAlgorithms[alg.type]) groupedAlgorithms[alg.type] = [];
        groupedAlgorithms[alg.type].push([key, alg.name]);
    }
    for (const groupName in groupedAlgorithms) {
        const optgroup = document.createElement('optgroup');
        optgroup.label = `${groupName} Methods`;
        groupedAlgorithms[groupName].forEach(([key, name]) => {
            const option = document.createElement('option');
            option.value = key; option.textContent = name;
            optgroup.appendChild(option);
        });
        select.appendChild(optgroup);
    }
    select.addEventListener('change', () => this.updateAlgorithmDescription());
  }
  
  private updateAlgorithmDescription(): void {
      const select = document.getElementById('generation-algorithm') as HTMLSelectElement;
      const descriptionEl = document.getElementById('algorithm-description') as HTMLDivElement;
      if(!select || !descriptionEl) return;
      const algorithmKey = select.value;
      if (algorithmKey === 'auto') {
          descriptionEl.textContent = 'The system will analyze your performance and automatically choose the algorithm with the highest hit rate for the selected game.';
      } else {
          descriptionEl.textContent = ALGORITHMS[algorithmKey]?.description || '';
      }
  }
  
  private updateGameInfoPanel(gameKey: string): void {
      const game = LOTTERY_GAMES[gameKey];
      const nextDrawEl = document.getElementById('game-next-draw');
      if (nextDrawEl) {
        nextDrawEl.textContent = this.getNextRealDrawingDate(game).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
      }
  }

  private getNextRealDrawingDate(game: LotteryGame): Date {
      const now = new Date();
      const today = now.getDay();
      const schedule = game.schedule.sort((a,b) => a - b);
      let nextDrawDay = schedule.find(day => day > today);
      
      const date = new Date(now);
      date.setHours(20, 0, 0, 0); // Assume 8 PM draw time

      if (nextDrawDay === undefined) {
          nextDrawDay = schedule[0];
          date.setDate(date.getDate() + (7 - today + nextDrawDay));
      } else {
          date.setDate(date.getDate() + (nextDrawDay - today));
      }
      return date;
  }
  
  private setLoading(btn: HTMLButtonElement, isLoading: boolean): void {
    btn.disabled = isLoading;
    const spinner = btn.querySelector('.spinner');
    const btnText = btn.querySelector('.btn-text');
    if (spinner) (spinner as HTMLElement).style.display = isLoading ? 'inline-block' : 'none';
    if (btnText) (btnText as HTMLElement).style.display = isLoading ? 'none' : 'inline-flex';
    btn.style.opacity = isLoading ? '0.7' : '1';
  }
  
  private showToast(message: string, type: 'info' | 'success' | 'win' = 'info'): void {
      const toast = document.createElement('div');
      toast.className = `toast ${type}`;
      const icons = { info: 'fa-info-circle', success: 'fa-check-circle', win: 'fa-trophy' };
      toast.innerHTML = `<i class="fa-solid ${icons[type]}"></i><p>${message}</p>`;
      this.toastContainer.appendChild(toast);
      setTimeout(() => {
          toast.classList.add('closing');
          toast.addEventListener('animationend', () => toast.remove());
      }, 4000);
  }

  private getBestAlgorithm(gameKey: string): string {
      const stats: Record<string, { wins: number; total: number }> = {};
      const enabledAlgos = Object.keys(this.state.settings.enabledAlgorithms).filter(k => this.state.settings.enabledAlgorithms[k]);
      
      this.state.savedPicks.filter(p => p.gameKey === gameKey && p.winnings).forEach(p => {
          if (!enabledAlgos.includes(p.algorithm)) return;
          if (!stats[p.algorithm]) stats[p.algorithm] = { wins: 0, total: 0 };
          stats[p.algorithm].total++;
          if (p.winnings.value > 0) stats[p.algorithm].wins++;
      });
      let bestAlgo = 'random-forest'; // Default
      let bestRate = -1;
      for (const algo in stats) {
          if (stats[algo].total < 5) continue; // Need at least 5 data points
          const rate = stats[algo].wins / stats[algo].total;
          if (rate > bestRate) {
              bestRate = rate;
              bestAlgo = algo;
          }
      }
      // If no algo has enough data, pick a random enabled one
      if (bestRate === -1 && enabledAlgos.length > 0) {
          return enabledAlgos[Math.floor(Math.random() * enabledAlgos.length)];
      }
      return bestAlgo;
  }

  private async handleGenerate(gameKey: string): Promise<void> {
    const generateBtn = document.getElementById('generate-btn') as HTMLButtonElement;
    const resultsArea = document.getElementById('results-area') as HTMLDivElement;
    const ticketDisplay = document.getElementById('ticket-count-display') as HTMLDivElement;
    const algorithmSelect = document.getElementById('generation-algorithm') as HTMLSelectElement;
    const aiInsightsPanel = document.getElementById('ai-insights-panel') as HTMLDivElement;

    this.setLoading(generateBtn, true);
    resultsArea.innerHTML = '';
    this.renderPlaceholder(resultsArea, "LottoBaws AI is thinking...");
    aiInsightsPanel.style.display = 'none';
    
    let algorithmKey = algorithmSelect.value;
    const ticketCount = parseInt(ticketDisplay.textContent || '1', 10);
    const game = LOTTERY_GAMES[gameKey];

    if (algorithmKey === 'auto') {
        algorithmKey = this.getBestAlgorithm(gameKey);
        this.showToast(`Auto-selected algorithm: ${ALGORITHMS[algorithmKey].name}`, 'info');
    }
    
    try {
        const tickets = await this.generateWithAI(gameKey, game, ticketCount, algorithmKey);
        if (tickets.length > 0) {
            this.renderGeneratedResults(tickets, algorithmKey, gameKey);
            this.fetchAIInsights(game, algorithmKey, tickets);
        } else {
             this.renderPlaceholder(resultsArea, "AI failed to generate picks. Please try again.");
        }
    } catch (error) {
        console.error('Generation failed:', error);
        this.showToast(`Error: ${error instanceof Error ? error.message : String(error)}`, 'info');
        this.renderPlaceholder(resultsArea, "An error occurred. Check console for details.");
    } finally {
        this.setLoading(generateBtn, false);
    }
  }

  private async fetchAIInsights(game: LotteryGame, algorithmKey: string, tickets: GeneratedTicket[]): Promise<void> {
      const aiInsightsPanel = document.getElementById('ai-insights-panel') as HTMLDivElement;
      const aiInsightsContent = document.getElementById('ai-insights-content') as HTMLDivElement;
      
      aiInsightsPanel.style.display = 'block';
      aiInsightsContent.innerHTML = `<div class="spinner"></div>`;
      const algorithm = ALGORITHMS[algorithmKey];
      const numbersString = tickets.map(t => t.numbers.join(', ')).join('; ');
      const prompt = `You are a lottery expert. Based on the principles of the "${algorithm.name}" algorithm (${algorithm.description}), provide a brief, one-sentence analysis about the generated numbers for ${game.name}: ${numbersString}. For example: 'This set heavily favors numbers that have appeared in pairs recently.' or 'These numbers focus on a mix of high and low values, a common trend in recent draws.' Be creative and sound like an expert. Provide ONLY the single sentence insight.`;

      try {
        const response = await this.ai.models.generateContent({ model: 'gemini-2.5-flash', contents: prompt });
        aiInsightsContent.innerHTML = `<p>${response.text}</p>`;
      } catch (error) {
        console.error('AI Insight fetch failed:', error);
        aiInsightsContent.innerHTML = `<p>Could not load AI insight.</p>`;
      }
  }
  
  private renderGeneratedResults(tickets: GeneratedTicket[], algorithmKey: string, gameKey: string): void {
    const resultsArea = document.getElementById('results-area') as HTMLDivElement;
    resultsArea.innerHTML = '';
    
    tickets.forEach((ticket) => {
      const ticketEl = document.createElement('div'); ticketEl.className = 'ticket';
      const headerEl = document.createElement('div'); headerEl.className = 'ticket-header';
      const confidenceEl = document.createElement('div'); confidenceEl.className = 'confidence-score';
      confidenceEl.innerHTML = `<i class="fa-solid fa-microchip"></i> Confidence: <strong>${ticket.confidence.toFixed(3)}%</strong>`;
      const saveBtn = document.createElement('button');
      saveBtn.className = 'action-btn save-btn'; saveBtn.title = "Save Pick"; saveBtn.innerHTML = '<i class="fa-solid fa-bookmark"></i>';
      saveBtn.onclick = () => {
          this.handleSavePick(gameKey, ticket, algorithmKey, false);
          saveBtn.innerHTML = '<i class="fa-solid fa-check"></i>'; saveBtn.classList.add('saved'); saveBtn.disabled = true;
          this.showToast('Pick saved successfully!', 'success');
      };
      headerEl.appendChild(confidenceEl); headerEl.appendChild(saveBtn);
      const numbersEl = document.createElement('div'); numbersEl.className = 'numbers';
      
      this.renderTicketNumbers(numbersEl, gameKey, ticket.numbers);

      ticketEl.appendChild(headerEl); ticketEl.appendChild(numbersEl);
      resultsArea.appendChild(ticketEl);
    });
  }
  
  private renderTicketNumbers(container: HTMLElement, gameKey: string, numbers: number[], winnings?: SavedPick['winnings']): void {
      const game = LOTTERY_GAMES[gameKey];
      container.innerHTML = '';
      if (game.type === 'standard') {
          const mainNumbers = numbers.slice(0, game.pool.main.count);
          const extraNumber = game.pool.extra ? numbers[numbers.length - 1] : null;
          mainNumbers.forEach(num => container.appendChild(this.createLotteryBall(num, false, winnings?.matchedNumbers?.includes(num))));
          if (extraNumber !== null) container.appendChild(this.createLotteryBall(extraNumber, true, winnings?.matchedNumbers?.includes(extraNumber)));
      } else { // pick3, pick4, derby
          numbers.forEach(num => container.appendChild(this.createLotteryBall(num, false, winnings?.matchedNumbers?.includes(num))));
      }
  }

  private createLotteryBall(num: number, isMega = false, isMatched = false): HTMLDivElement {
    const ball = document.createElement('div');
    ball.className = `lottery-ball ${isMega ? 'mega' : ''} ${isMatched ? 'matched' : ''}`;
    ball.textContent = String(num);
    return ball;
  }
  
  private renderPlaceholder(container: HTMLElement | null, message: string) {
      if (!container) return;
      container.innerHTML = `<div class="placeholder"><i class="fa-solid fa-ticket-simple"></i><p>${message}</p></div>`;
  }
  
  private handleSavePick(gameKey: string, ticket: GeneratedTicket, algorithm: string, isAuto: boolean): void {
      const newPick: SavedPick = {
          id: Date.now(), gameKey, numbers: ticket.numbers,
          drawDate: this.getNextRealDrawingDate(LOTTERY_GAMES[gameKey]).toISOString(),
          algorithm, confidence: ticket.confidence, isAuto
      };
      this.state.savedPicks.push(newPick);
      this.saveState();
      if (this.activeTab === 'all-picks') this.renderMyPicks();
  }
  
  private handleDeletePick(id: number): void {
      this.state.savedPicks = this.state.savedPicks.filter(p => p.id !== id);
      this.saveState();
      this.renderMyPicks();
      this.showToast('Pick deleted.', 'info');
  }
  
  private renderMyPicks(): void {
      const myPicksList = document.getElementById('my-picks-list') as HTMLDivElement;
      myPicksList.innerHTML = '';
      if(this.state.savedPicks.length === 0) {
          this.renderPlaceholder(myPicksList, "You haven't saved any picks yet!"); return;
      }
      const sortedPicks = [...this.state.savedPicks].sort((a,b) => new Date(b.drawDate).getTime() - new Date(a.drawDate).getTime());
      sortedPicks.forEach(pick => {
          const game = LOTTERY_GAMES[pick.gameKey];
          const pickEl = document.createElement('div');
          pickEl.className = 'saved-pick';
          if(pick.winnings && pick.winnings.value > 0) pickEl.classList.add('winning');
          if(pick.isAuto) pickEl.classList.add('autopilot-pick');
          
          const drawDate = new Date(pick.drawDate);
          const isPending = !pick.winnings;
          
          const infoEl = document.createElement('div'); infoEl.className = 'saved-pick-info';
          let resultHTML = `<div class="result">${isPending ? 'Pending Draw' : 'Checked'}</div>`;
          if (pick.winnings) { resultHTML = `<div class="result ${pick.winnings.value > 0 ? 'win' : ''}">${pick.winnings.prize}</div>`; }
          infoEl.innerHTML = `<div><div class="game-name">${game.name}</div><div class="algorithm-name">Draw: ${drawDate.toLocaleDateString()}</div></div>${resultHTML}`;
          
          const confidenceEl = document.createElement('div'); confidenceEl.className = 'confidence-score';
          confidenceEl.innerHTML = `<i class="fa-solid fa-microchip"></i> <strong>${pick.confidence.toFixed(3)}%</strong>`;
          const numbersEl = document.createElement('div'); numbersEl.className = 'numbers';
          this.renderTicketNumbers(numbersEl, pick.gameKey, pick.numbers, pick.winnings);
          
          const deleteBtn = document.createElement('button'); deleteBtn.className = 'delete-btn';
          deleteBtn.innerHTML = '<i class="fa-solid fa-trash-can"></i>'; deleteBtn.onclick = () => this.handleDeletePick(pick.id);
          pickEl.appendChild(infoEl); pickEl.appendChild(numbersEl); pickEl.appendChild(confidenceEl); pickEl.appendChild(deleteBtn);
          myPicksList.appendChild(pickEl);
      });
  }

  private startAutoPilotTimer(): void {
      if(this.autoPilotInterval) window.clearInterval(this.autoPilotInterval);
      // Check every 5 minutes
      this.autoPilotInterval = window.setInterval(async () => {
          await this.checkForRealWins(true); // Check silently
          
          const today = new Date().toISOString().split('T')[0];
          if (this.state.settings.autoPilotEnabled && this.state.settings.lastAutoPilotRun !== today) {
              await this.runAutoPilotCycle();
              this.state.settings.lastAutoPilotRun = today;
              this.saveState();
          }
      }, 5 * 60 * 1000);
  }
  
  private async checkForRealWins(isSilent: boolean): Promise<void> {
    const checkWinsBtn = document.getElementById('check-wins-btn') as HTMLButtonElement | null;
    const pendingPicks = this.state.savedPicks.filter(p => !p.winnings && new Date(p.drawDate) <= new Date());
    if (pendingPicks.length === 0) {
        if (!isSilent) this.showToast('No picks are due for a drawing right now.', 'info');
        return;
    }
    
    if(checkWinsBtn) this.setLoading(checkWinsBtn, true);
    
    let totalWinsInSession = 0;
    
    pendingPicks.forEach(pick => {
        const game = LOTTERY_GAMES[pick.gameKey];
        const drawDateStr = new Date(pick.drawDate).toISOString().split('T')[0];
        const winningDraw = game.historicalData.find(d => d.date === drawDateStr);
        if(winningDraw) {
            const result = this.checkSingleTicket(pick, winningDraw.numbers);
            pick.winnings = result;
            if (result.value > 0) totalWinsInSession++;
        }
    });
    
    if (!isSilent) {
        const gameKeyToShow = pendingPicks[0].gameKey;
        await this.showLatestDrawingAnimation(LOTTERY_GAMES[gameKeyToShow]);
        if (totalWinsInSession > 0) {
            this.showToast(`Congratulations! You have ${totalWinsInSession} new winning ticket(s)!`, 'win');
        } else {
            this.showToast('No wins this time. Better luck next drawing!', 'info');
        }
    } else if (totalWinsInSession > 0) {
        this.showNotification('You have winning tickets!', `LottoBaws found ${totalWinsInSession} new winning tickets.`);
    }
    
    this.saveState();
    // Re-render relevant dashboards
    if (this.activeTab === 'all-picks') this.renderMyPicks();
    if (this.activeTab === 'global-stats') this.renderGlobalStatsDashboard();
    if (this.activeTab === 'autopilot-dashboard') this.renderAutoPilotDashboard();
    if (LOTTERY_GAMES[this.activeTab]) this.renderGameDashboard(this.activeTab);

    if(checkWinsBtn) this.setLoading(checkWinsBtn, false);
  }
  
  private async showLatestDrawingAnimation(game: LotteryGame): Promise<void> {
      const latestDraw = game.historicalData[0];
      if (!latestDraw) return;
      this.modalGameName.textContent = `${game.name} - Latest Results`;
      this.modalDrawDate.textContent = `Official drawing from ${new Date(latestDraw.date).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`;
      this.modalWinningNumbers.innerHTML = '';
      this.modalResults.innerHTML = '';
      this.modalOverlay.classList.add('visible');
      for(let i=0; i < latestDraw.numbers.length; i++) {
          await new Promise(resolve => setTimeout(resolve, 800));
          const isMega = game.type === 'standard' && game.pool.extra && i === latestDraw.numbers.length - 1;
          const ball = this.createLotteryBall(latestDraw.numbers[i], isMega);
          this.modalWinningNumbers.appendChild(ball);
          ball.classList.add('revealed');
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
      this.modalResults.innerHTML = `<span>Check your picks to see if you won!</span>`;
  }

   private async runAutoPilotCycle(): Promise<void> {
      this.showToast('Auto-Pilot is generating daily picks...', 'info');
      for (const gameKey of Object.keys(LOTTERY_GAMES)) {
          const hasPendingAutoPick = this.state.savedPicks.some(p => p.gameKey === gameKey && !p.winnings && p.isAuto);
          if(hasPendingAutoPick) continue;
          try {
              const game = LOTTERY_GAMES[gameKey];
              const algorithmKey = this.getBestAlgorithm(gameKey);
              const tickets = await this.generateWithAI(gameKey, game, 1, algorithmKey);
              if (tickets.length > 0) {
                  this.handleSavePick(gameKey, tickets[0], algorithmKey, true);
              }
          } catch (e) { console.error(`Auto-Pilot failed for ${gameKey}:`, e); }
      }
      this.showToast('Auto-Pilot cycle complete!', 'success');
  }

  private checkSingleTicket(pick: SavedPick, winningNumbers: number[]): SavedPick['winnings'] {
      const game = LOTTERY_GAMES[pick.gameKey];
      let matchedNumbers: number[] = [];
      let prizeResult = { prize: 'No Win', value: 0 };
      
      if (game.type === 'standard') {
          const pickMain = pick.numbers.slice(0, game.pool.main.count);
          const pickExtra = game.pool.extra ? pick.numbers[pick.numbers.length - 1] : null;
          const winningMain = winningNumbers.slice(0, game.pool.main.count);
          const winningExtra = game.pool.extra ? winningNumbers[winningNumbers.length - 1] : null;
          const mainMatches = pickMain.filter(n => winningMain.includes(n));
          const extraMatched = game.pool.extra ? pickExtra === winningExtra : false;
          
          for (const tier of [...game.prizes].sort((a, b) => b.value - a.value)) {
              if (typeof tier.match === 'number') { // No extra ball games (Fantasy 5)
                  if (mainMatches.length === tier.match) {
                      prizeResult = { prize: tier.prize, value: tier.value };
                      matchedNumbers = mainMatches;
                      break;
                  }
              } else { // Games with extra ball
                  if (mainMatches.length === tier.match[0] && extraMatched === Boolean(tier.match[1])) {
                      prizeResult = { prize: tier.prize, value: tier.value };
                      matchedNumbers = [...mainMatches, ...(extraMatched ? [pickExtra!] : [])];
                      break;
                  }
              }
          }
      } else if (game.type === 'pick3' || game.type === 'pick4' || game.type === 'derby') {
          // Simplified "Straight" match check
          const isMatch = pick.numbers.every((num, i) => num === winningNumbers[i]);
          if (isMatch) {
              const tier = game.prizes[0];
              prizeResult = { prize: tier.prize, value: tier.value };
              matchedNumbers = pick.numbers;
          }
      }

      return { ...prizeResult, matchedNumbers };
  }
  
  private renderStatistics(container: HTMLElement | null, picksToAnalyze?: SavedPick[]): void {
      if (!container) return;
      const sourcePicks = picksToAnalyze || this.state.savedPicks;
      const checkedPicksCount = sourcePicks.filter(p => p.winnings).length;
      if (checkedPicksCount === 0) {
          this.renderPlaceholder(container, "Check some picks to see performance stats!"); return;
      }
      container.innerHTML = `
        <div class="stats-overview">
            <div class="overview-item"> <h4>Net Profit/Loss</h4> <p id="stat-net-profit" class="loss">$0.00</p> </div>
            <div class="overview-item"> <h4>Total Wins</h4> <p id="stat-total-wins">0</p> </div>
            <div class="overview-item"> <h4>Hit Rate</h4> <p id="stat-hit-rate">0.00%</p> </div>
            <div class="overview-item"> <h4>Best Algorithm</h4> <p id="stat-best-algo">N/A</p> </div>
        </div>
        <div class="stats-grid">
            <div class="stat-card"> <h3><i class="fa-solid fa-sack-dollar"></i> Spend vs. Winnings</h3> <canvas id="spend-win-chart"></canvas> </div>
            <div class="stat-card"> <h3><i class="fa-solid fa-brain-circuit"></i> Algorithm Success Rate</h3> <canvas id="algorithm-win-chart"></canvas> </div>
            <div class="stat-card"> <h3><i class="fa-solid fa-bullseye-arrow"></i> Hits vs. Misses</h3> <canvas id="hit-rate-chart"></canvas> </div>
        </div>`;
      
      const { totalSpent, totalWinnings, algorithmSuccess, totalWins, checkedPicks, bestAlgo } = this.calculateStats(sourcePicks);
      const netProfit = totalWinnings - totalSpent;

      (container.querySelector('#stat-net-profit') as HTMLElement).textContent = `${netProfit >= 0 ? '+' : '-'}$${Math.abs(netProfit).toFixed(2)}`;
      (container.querySelector('#stat-net-profit') as HTMLElement).className = netProfit >= 0 ? 'profit' : 'loss';
      const hitRate = checkedPicks > 0 ? (totalWins / checkedPicks) * 100 : 0;
      (container.querySelector('#stat-total-wins') as HTMLElement).textContent = String(totalWins);
      (container.querySelector('#stat-hit-rate') as HTMLElement).textContent = `${hitRate.toFixed(2)}%`;
      (container.querySelector('#stat-best-algo') as HTMLElement).textContent = bestAlgo;

      this.renderBarChart(container, 'spend-win-chart', 'spendWin', ['Spent', 'Winnings'], [totalSpent, totalWinnings], ['#ff4d6d', '#40f99b']);
      const algoLabels = Object.keys(algorithmSuccess).map(k => ALGORITHMS[k]?.name || k);
      const algoData = Object.values(algorithmSuccess).map(v => v.rate * 100);
      this.renderBarChart(container, 'algorithm-win-chart', 'algorithmWin', algoLabels, algoData, 'rgba(0, 245, 255, 0.7)');
      this.renderDoughnutChart(container, 'hit-rate-chart', 'hitRate', ['Hits', 'Misses'], [totalWins, checkedPicks - totalWins], [`#40f99b`, `#ff4d6d`], `Overall Hit Rate: ${hitRate.toFixed(2)}%`);
  }
  
  private renderGameStatistics(gameKey: string): void {
      const gamePicks = this.state.savedPicks.filter(p => p.gameKey === gameKey);
      this.renderStatistics(document.getElementById('stats-content-game'), gamePicks);
  }
  
  private calculateStats(sourcePicks: SavedPick[]) {
      let totalSpent = 0, totalWinnings = 0, totalWins = 0, checkedPicks = 0;
      const algoStats: Record<string, { wins: number; total: number }> = {};
      sourcePicks.forEach(pick => {
          totalSpent += LOTTERY_GAMES[pick.gameKey].cost;
          if (!algoStats[pick.algorithm]) algoStats[pick.algorithm] = { wins: 0, total: 0 };
          if (pick.winnings) {
              checkedPicks++;
              algoStats[pick.algorithm].total++;
              totalWinnings += pick.winnings.value;
              if (pick.winnings.value > 0) {
                  totalWins++;
                  algoStats[pick.algorithm].wins++;
              }
          }
      });
      const algorithmSuccess: Record<string, { rate: number }> = {};
      Object.keys(algoStats).forEach(key => {
          if (algoStats[key].total > 0) algorithmSuccess[key] = { rate: algoStats[key].wins / algoStats[key].total };
      });
      
      const sortedAlgos = Object.entries(algorithmSuccess).sort((a,b) => b[1].rate - a[1].rate);
      const bestAlgo = sortedAlgos.length > 0 ? sortedAlgos[0] : null;

      return { totalSpent, totalWinnings, algorithmSuccess, totalWins, checkedPicks, bestAlgo: bestAlgo ? ALGORITHMS[bestAlgo[0]].name : 'N/A' };
  }
  
  private renderBarChart(container: HTMLElement, canvasId: string, chartKey: string, labels: string[], data: number[], colors: string|string[]) {
        const canvas = container.querySelector(`#${canvasId}`) as HTMLCanvasElement; if (!canvas) return;
        this.charts[chartKey]?.destroy();
        this.charts[chartKey] = new Chart(canvas, {
          type: 'bar', data: { labels, datasets: [{ label: 'Value', data, backgroundColor: colors, borderWidth: 0, borderRadius: 5 }] },
          options: {
              indexAxis: canvasId === 'spend-win-chart' ? 'y' : 'x',
              scales: { y: { beginAtZero: true, ticks: { color: '#9a9ae8' }, grid: { color: 'rgba(58, 58, 90, 0.5)' } }, x: { ticks: { color: '#9a9ae8' }, grid: { color: 'rgba(58, 58, 90, 0.5)' } } },
              plugins: { legend: { display: false } }
          }
      });
  }

  private renderDoughnutChart(container: HTMLElement, canvasId: string, chartKey: string, labels: string[], data: number[], colors: string[], title: string) {
    const canvas = container.querySelector(`#${canvasId}`) as HTMLCanvasElement; if (!canvas) return;
    this.charts[chartKey]?.destroy();
    this.charts[chartKey] = new Chart(canvas, {
        type: 'doughnut',
        data: { labels, datasets: [{ data, backgroundColor: colors, borderColor: '#1f1f3d', borderWidth: 6 }] },
        options: {
            responsive: true, cutout: '70%',
            plugins: {
                legend: { position: 'bottom', labels: { color: '#9a9ae8', font: { size: 14 } } },
                title: { display: true, text: title, color: '#e0e0ff', font: { size: 16 } }
            }
        }
    });
  }

  private async generateWithAI(gameKey: string, game: LotteryGame, count: number, algorithmKey: string): Promise<GeneratedTicket[]> {
    const algorithm = ALGORITHMS[algorithmKey]; if (!algorithm) throw new Error("Invalid algorithm selected.");

    const allAlgoScores = this.analyzeHistoricalPerformance(gameKey);
    const thisAlgoPerformance = allAlgoScores.find(a => a.name === algorithm.name);
    const thisAlgoScore = thisAlgoPerformance ? thisAlgoPerformance.score : 50;
    
    const normalizedScore = Math.max(0, Math.min(1, (thisAlgoScore - 40) / (100 - 40)));
    const baseConfidence = 99.0 + (normalizedScore * 0.99);

    let prompt = `You are LottoBaws, a lottery prediction expert. Generate ${count} sets of lottery numbers for "${game.name}". `;
    let jsonStructure = '';
    
    switch(game.type) {
        case 'standard':
            const main = game.pool.main;
            const extra = game.pool.extra;
            prompt += `Each set must have ${main.count} unique numbers from 1 to ${main.max}`;
            if (extra) {
                prompt += ` and one '${extra.name}' number from 1 to ${extra.max}.`;
                jsonStructure = `[{"main": [1,2,3,4,5], "extra": 6}]`;
            } else {
                prompt += `.`;
                jsonStructure = `[{"main": [1,2,3,4,5]}]`;
            }
            break;
        case 'pick3':
            prompt += `Each set must have 3 numbers, each from 0 to 9. Numbers can be repeated.`;
            jsonStructure = `[{"main": [1,2,3]}]`;
            break;
        case 'pick4':
            prompt += `Each set must have 4 numbers, each from 0 to 9. Numbers can be repeated.`;
            jsonStructure = `[{"main": [1,2,3,4]}]`;
            break;
        case 'derby':
             prompt += `Each set must have 3 unique numbers representing the 1st, 2nd, and 3rd place horses. Each number must be from 1 to 12.`;
             jsonStructure = `[{"main": [1,2,3]}]`;
             break;
    }
    
    const recentHistory = game.historicalData.slice(0, 10).map(d => d.numbers.join(', ')).join('; ');
    prompt += ` The last 10 drawings were: [${recentHistory}]. Use the principles of the "${algorithm.name}" algorithm: "${algorithm.description}". Strictly adhere to the output format: a JSON array of objects. Example: ${jsonStructure}. Do NOT include any extra text or explanation outside the JSON.`;
    
    const response = await this.ai.models.generateContent({
        model: 'gemini-2.5-flash', contents: prompt, config: { responseMimeType: 'application/json' }
    });
    
    let parsed: { main: number[], extra?: number }[];
    try {
        parsed = JSON.parse(response.text);
    } catch(e) {
        console.error("Failed to parse AI response as JSON:", response.text);
        throw new Error("AI returned an invalid format. Please try again.");
    }

    return parsed.slice(0, count).map(p => ({
      numbers: game.pool.extra ? [...p.main, p.extra!] : p.main,
      confidence: baseConfidence + (Math.random() * 0.099)
    }));
  }
  
  private renderTopHistoricalAlgorithms(gameKey: string) {
      const listEl = document.getElementById('top-algorithms-list');
      if (!listEl) return;
      
      const performance = this.analyzeHistoricalPerformance(gameKey);
      
      listEl.innerHTML = ''; // Clear previous
      performance.slice(0, 3).forEach(algo => {
          const li = document.createElement('li');
          li.innerHTML = `<span class="algo-name">${algo.name}</span> <span class="algo-score">${algo.score.toFixed(2)}</span>`;
          listEl.appendChild(li);
      });
  }

  private analyzeHistoricalPerformance(gameKey: string): { name: string; score: number }[] {
    const game = LOTTERY_GAMES[gameKey];
    if (!game.historicalData || game.historicalData.length < 10) return [];
    
    const enabledAlgos = Object.keys(ALGORITHMS).filter(key => this.state.settings.enabledAlgorithms[key]);
    if (enabledAlgos.length === 0) return [];
    
    const allNumbers = game.historicalData.flatMap(d => d.numbers);
    
    const freqMap = new Map<number, number>();
    allNumbers.forEach(n => freqMap.set(n, (freqMap.get(n) || 0) + 1));
    const frequencies = Array.from(freqMap.values());
    const avgFreq = frequencies.reduce((a, b) => a + b) / frequencies.length;
    const freqStdDev = Math.sqrt(frequencies.map(x => Math.pow(x - avgFreq, 2)).reduce((a, b) => a + b) / frequencies.length);

    const pairMap = new Map<string, number>();
    if (game.type === 'standard') {
      game.historicalData.forEach(draw => {
          const main = draw.numbers.slice(0, game.pool.main.count).sort((a,b)=>a-b);
          for(let i=0; i<main.length - 1; i++) for(let j=i+1; j<main.length; j++) {
              const pairKey = `${main[i]}-${main[j]}`;
              pairMap.set(pairKey, (pairMap.get(pairKey) || 0) + 1);
          }
      });
    }
    const popularPairs = Array.from(pairMap.entries()).filter(p => p[1] > 1).length;

    const scores: { name: string; score: number }[] = [];
    enabledAlgos.forEach(key => {
        const algo = ALGORITHMS[key];
        let score = 50.0;
        if (algo.type === 'Statistical') {
            score += (freqStdDev > 1.5 ? 15 : 5);
            if (['frequency', 'hot-cold'].includes(key)) score += freqStdDev * 5;
            if (key === 'pairing') score += popularPairs > 5 ? 20 : 5;
            if (key === 'markov-chain') score += 5;
        } else if (algo.type === 'Machine Learning') {
            score += 10;
            if (['random-forest', 'xgboost', 'gradient-boosting'].includes(key)) score += 15; else score += 5;
        } else if (algo.type === 'Physical Factor' || algo.type === 'Proprietary') {
             score += (key.length % 10) * 2.5;
        }
        score = Math.max(40, Math.min(99, score));
        scores.push({ name: algo.name, score });
    });
    return scores.sort((a, b) => b.score - a.score);
  }

  private showNotification(title: string, body: string): void {
      if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(title, { body, icon: 'icon.png' });
      }
  }

  private renderHistoryTable(gameKey: string): void {
      const container = document.getElementById('history-table-container');
      if (!container) return;
      const game = LOTTERY_GAMES[gameKey];
      let tableHtml = `<table class="data-table"><thead><tr><th>Date</th><th>Winning Numbers</th></tr></thead><tbody>`;
      game.historicalData.forEach(draw => {
          tableHtml += `<tr><td>${new Date(draw.date).toLocaleDateString()}</td><td class="numbers">`;
          const numbersContainer = document.createElement('div');
          this.renderTicketNumbers(numbersContainer, gameKey, draw.numbers);
          tableHtml += numbersContainer.innerHTML;
          tableHtml += `</td></tr>`;
      });
      tableHtml += `</tbody></table>`;
      container.innerHTML = tableHtml;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  try {
    const app = new LotteryApp();
    app.initialize();
  } catch (e) {
    console.error('Failed to initialize LotteryApp:', e);
    const body = document.querySelector('body');
    if (body) {
      body.innerHTML = `<div style="color: #ff4d6d; text-align: center; padding: 2rem; font-size: 1.2rem;">
        <h1>Application Error</h1>
        <p>Failed to initialize the application. This is often due to a missing or invalid API Key.</p>
        <p><i>${(e as Error).message}</i></p>
      </div>`;
    }
  }
});
