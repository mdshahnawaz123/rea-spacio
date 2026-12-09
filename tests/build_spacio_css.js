const fs = require('fs');
const path = require('path');

const cloneCssPath = path.resolve('spacio-clone/src/style.css');
const baseCloneCss = fs.readFileSync(cloneCssPath, 'utf8');

const overlayRules = `
/* ==========================================================================
   SPACIO.AI EXACT 1:1 REPLICATION OVERRIDES FOR APP.HTML
   ========================================================================== */
html, body {
  margin: 0 !important;
  padding: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  overflow: hidden !important;
  background: #eef1f6 !important;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
}

.spacio-viewport-root,
.spacio-viewport-root.main {
  display: block !important;
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  overflow: hidden !important;
  background: #eef1f6 !important;
  margin: 0 !important;
  padding: 0 !important;
}

.spacio-vp-canvas {
  position: absolute !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  z-index: 1 !important;
  outline: none !important;
}

.spacio-vp-canvas canvas {
  width: 100% !important;
  height: 100% !important;
  display: block !important;
}

/* Floating Top Bar */
.spacio-top-bar {
  position: absolute !important;
  top: 14px !important;
  left: 16px !important;
  right: 16px !important;
  height: 48px !important;
  background: #ffffff !important;
  border-radius: 10px !important;
  box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.08), 0 2px 6px -1px rgba(0, 0, 0, 0.04) !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  padding: 0 14px !important;
  z-index: 50 !important;
  box-sizing: border-box !important;
}

.top-left-section {
  display: flex !important;
  align-items: center !important;
  gap: 12px !important;
}

.spacio-logo-badge {
  display: flex !important;
  align-items: center !important;
  text-decoration: none !important;
}

.spacio-logo-badge .logo-svg {
  width: 26px !important;
  height: 26px !important;
}

.project-pill {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  padding: 4px 10px !important;
  border-radius: 8px !important;
  border: 1px solid transparent !important;
  cursor: pointer !important;
  transition: all 0.15s !important;
}

.project-pill:hover {
  background: #f8fafc !important;
  border-color: rgba(0, 0, 0, 0.08) !important;
}

.project-title-group {
  display: flex !important;
  flex-direction: column !important;
}

.pname-input {
  border: none !important;
  outline: none !important;
  background: transparent !important;
  font-weight: 700 !important;
  font-size: 13px !important;
  color: #111827 !important;
  padding: 0 !important;
  width: 140px !important;
  cursor: pointer !important;
}

.pname-input:focus {
  background: #ffffff !important;
  border: 1px solid #2563eb !important;
  border-radius: 4px !important;
  padding: 1px 4px !important;
}

.project-sub {
  font-size: 10.5px !important;
  color: #9ca3af !important;
  line-height: 1.1 !important;
}

.pill-caret {
  font-size: 10px !important;
  color: #64748b !important;
  margin-left: 2px !important;
}

.pinned-metrics-row {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
}

.metric-pill {
  position: relative !important;
  display: flex !important;
  align-items: center !important;
  background: #f8fafc !important;
  border: 1px solid #e2e8f0 !important;
  border-radius: 6px !important;
  padding: 3px 8px !important;
  font-size: 11.5px !important;
  cursor: pointer !important;
  transition: all 0.15s !important;
}

.metric-pill:hover {
  background: #ffffff !important;
  border-color: #cbd5e1 !important;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06) !important;
}

.metric-pill-inner {
  display: flex !important;
  align-items: baseline !important;
  gap: 3px !important;
}

.metric-title {
  font-size: 10.5px !important;
  font-weight: 600 !important;
  color: #4b5563 !important;
}

.metric-val {
  font-size: 12.5px !important;
  font-weight: 700 !important;
  color: #111827 !important;
}

.metric-unit {
  font-size: 10.5px !important;
  color: #6b7280 !important;
}

.metric-hover-actions {
  display: none !important;
  position: absolute !important;
  top: 100% !important;
  left: 0 !important;
  background: #ffffff !important;
  border: 1px solid #e2e8f0 !important;
  border-radius: 6px !important;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1) !important;
  padding: 4px !important;
  flex-direction: column !important;
  gap: 2px !important;
  z-index: 100 !important;
  white-space: nowrap !important;
}

.metric-pill:hover .metric-hover-actions {
  display: flex !important;
}

.metric-act-btn {
  border: none !important;
  background: transparent !important;
  padding: 4px 8px !important;
  font-size: 11px !important;
  color: #334155 !important;
  text-align: left !important;
  border-radius: 4px !important;
  cursor: pointer !important;
}

.metric-act-btn:hover {
  background: #f1f5f9 !important;
  color: #0f172a !important;
}

.top-right-section {
  display: flex !important;
  align-items: center !important;
  gap: 12px !important;
}

.save-status {
  font-size: 11px !important;
  color: #94a3b8 !important;
}

.quota-pill {
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-end !important;
  line-height: 1.2 !important;
}

.quota-text {
  font-size: 11px !important;
  color: #475569 !important;
}

.quota-text b {
  color: #ef4444 !important;
  font-weight: 700 !important;
}

.quota-sub {
  font-size: 9.5px !important;
  color: #94a3b8 !important;
}

.btn-upgrade {
  background: transparent !important;
  color: #2563eb !important;
  font-weight: 600 !important;
  font-size: 11.5px !important;
  border: 1px solid rgba(37, 99, 235, 0.3) !important;
  border-radius: 6px !important;
  padding: 4px 10px !important;
  cursor: pointer !important;
  transition: all 0.15s !important;
}

.btn-upgrade:hover {
  background: #eff6ff !important;
  border-color: #2563eb !important;
}

.action-icon-group {
  display: flex !important;
  align-items: center !important;
  gap: 4px !important;
}

.top-icon-btn {
  width: 32px !important;
  height: 32px !important;
  border-radius: 6px !important;
  border: 1px solid #e2e8f0 !important;
  background: #ffffff !important;
  color: #475569 !important;
  font-size: 13px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  cursor: pointer !important;
  transition: all 0.15s !important;
}

.top-icon-btn:hover {
  background: #f1f5f9 !important;
  color: #0f172a !important;
  border-color: #cbd5e1 !important;
}

.user-avatar-badge {
  width: 28px !important;
  height: 28px !important;
  border-radius: 50% !important;
  background: #2563eb !important;
  color: #ffffff !important;
  font-weight: 700 !important;
  font-size: 12px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  box-shadow: 0 2px 6px rgba(37, 99, 235, 0.35) !important;
  cursor: pointer !important;
}

/* Left Floating Dark Dock */
.spacio-dark-dock {
  position: absolute !important;
  top: 76px !important;
  left: 16px !important;
  width: 44px !important;
  background: #181c23 !important;
  border-radius: 10px !important;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22) !important;
  padding: 6px 4px !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 4px !important;
  z-index: 50 !important;
  border: 1px solid rgba(255, 255, 255, 0.08) !important;
  box-sizing: border-box !important;
}

.spacio-dock-btn {
  width: 36px !important;
  height: 36px !important;
  border-radius: 7px !important;
  background: transparent !important;
  border: none !important;
  color: #94a3b8 !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: center !important;
  justify-content: center !important;
  gap: 2px !important;
  cursor: pointer !important;
  transition: all 0.15s !important;
  padding: 0 !important;
}

.spacio-dock-btn svg {
  width: 17px !important;
  height: 17px !important;
  stroke: currentColor !important;
}

.spacio-dock-btn span {
  font-size: 8px !important;
  font-weight: 600 !important;
  letter-spacing: -0.2px !important;
  opacity: 0.85 !important;
  line-height: 1 !important;
}

.spacio-dock-btn:hover {
  background: #262b36 !important;
  color: #ffffff !important;
}

.spacio-dock-btn.active {
  background: #2563eb !important;
  color: #ffffff !important;
  box-shadow: 0 2px 8px rgba(37, 99, 235, 0.4) !important;
}

/* Floating Drawers */
.floating-drawer {
  position: absolute !important;
  top: 76px !important;
  left: 68px !important;
  background: #ffffff !important;
  border-radius: 12px !important;
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.16) !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  z-index: 60 !important;
  max-height: calc(100vh - 100px) !important;
  overflow: hidden !important;
  display: flex !important;
  flex-direction: column !important;
  animation: drawerSlideIn 0.18s cubic-bezier(0.16, 1, 0.3, 1) !important;
}

@keyframes drawerSlideIn {
  from { opacity: 0; transform: translateX(-12px); }
  to { opacity: 1; transform: translateX(0); }
}

.drawer-header {
  padding: 12px 14px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  border-bottom: 1px solid #e2e8f0 !important;
  background: #f8fafc !important;
}

.drawer-title {
  font-weight: 700 !important;
  font-size: 13px !important;
  color: #1e293b !important;
}

.close-btn {
  background: transparent !important;
  border: none !important;
  font-size: 14px !important;
  color: #64748b !important;
  cursor: pointer !important;
  width: 24px !important;
  height: 24px !important;
  border-radius: 4px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
}

.close-btn:hover {
  background: #e2e8f0 !important;
  color: #0f172a !important;
}

.drawer-body {
  padding: 12px 14px !important;
  overflow-y: auto !important;
  flex: 1 !important;
}

.drawer-card {
  background: #ffffff !important;
  border: 1px solid #e2e8f0 !important;
  border-radius: 8px !important;
  padding: 10px 12px !important;
  margin-bottom: 8px !important;
}

.drawer-card-title {
  font-size: 11px !important;
  font-weight: 700 !important;
  color: #475569 !important;
  letter-spacing: 0.3px !important;
  text-transform: uppercase !important;
}

.drawer-input, .drawer-select {
  width: 100% !important;
  border: 1px solid #cbd5e1 !important;
  border-radius: 6px !important;
  padding: 7px 10px !important;
  font-size: 12px !important;
  font-family: inherit !important;
  margin-top: 4px !important;
  background: #ffffff !important;
  color: #1e293b !important;
  outline: none !important;
  box-sizing: border-box !important;
  transition: border-color 0.15s !important;
}

.drawer-input:focus, .drawer-select:focus {
  border-color: #2563eb !important;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15) !important;
}

.field-label {
  font-size: 11px !important;
  font-weight: 600 !important;
  color: #475569 !important;
}

.field-row-split {
  display: grid !important;
  grid-template-columns: 1fr 1fr !important;
  gap: 8px !important;
}

/* Bottom Center 12-Tool Architectural CAD Dock */
.bottom-dock-container {
  position: absolute !important;
  bottom: 20px !important;
  left: 50% !important;
  transform: translateX(-50%) !important;
  z-index: 50 !important;
  pointer-events: none !important;
}

.bottom-dock-ribbon {
  background: #ffffff !important;
  border-radius: 12px !important;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12) !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  padding: 5px 8px !important;
  display: flex !important;
  align-items: center !important;
  gap: 4px !important;
  pointer-events: auto !important;
}

.bottom-tool-btn {
  width: 34px !important;
  height: 34px !important;
  border-radius: 8px !important;
  background: transparent !important;
  border: none !important;
  color: #475569 !important;
  font-size: 15px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  cursor: pointer !important;
  transition: all 0.15s !important;
  padding: 0 !important;
}

.bottom-tool-btn:hover {
  background: #f1f5f9 !important;
  color: #0f172a !important;
}

.bottom-tool-btn.active {
  background: #eff6ff !important;
  color: #2563eb !important;
  box-shadow: 0 0 0 2px #2563eb !important;
}

/* Welcome Mohd Onboarding Card */
.welcome-card {
  position: absolute !important;
  top: 76px !important;
  right: 68px !important;
  width: 260px !important;
  background: #ffffff !important;
  border-radius: 12px !important;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.14) !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  z-index: 50 !important;
  padding: 16px !important;
  display: block !important;
  box-sizing: border-box !important;
}

.welcome-header {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  margin-bottom: 4px !important;
}

.welcome-title {
  font-weight: 700 !important;
  font-size: 13.5px !important;
  color: #1e293b !important;
}

.welcome-sub {
  font-size: 11px !important;
  color: #64748b !important;
  margin-bottom: 12px !important;
}

.welcome-progress-text {
  display: flex !important;
  justify-content: space-between !important;
  font-size: 10.5px !important;
  font-weight: 600 !important;
  color: #475569 !important;
  margin-bottom: 5px !important;
}

.welcome-progress-bar {
  width: 100% !important;
  height: 5px !important;
  background: #e2e8f0 !important;
  border-radius: 999px !important;
  overflow: hidden !important;
  margin-bottom: 12px !important;
}

.welcome-progress-fill {
  width: 0% !important;
  height: 100% !important;
  background: #2563eb !important;
  border-radius: 999px !important;
  transition: width 0.3s ease !important;
}

.task-list {
  display: flex !important;
  flex-direction: column !important;
  gap: 6px !important;
}

.task-item {
  position: relative !important;
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  padding: 8px 10px !important;
  border-radius: 8px !important;
  border: 1px solid #f1f5f9 !important;
  background: #ffffff !important;
  cursor: pointer !important;
  transition: all 0.15s !important;
}

.task-item:hover {
  background: #f8fafc !important;
  border-color: #cbd5e1 !important;
}

.task-left {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  font-size: 11.5px !important;
  font-weight: 500 !important;
  color: #334155 !important;
}

.task-circle {
  width: 14px !important;
  height: 14px !important;
  border-radius: 50% !important;
  border: 1.5px solid #cbd5e1 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
}

.task-item.completed .task-circle {
  background: #10b981 !important;
  border-color: #10b981 !important;
}

.task-item.completed .task-circle::after {
  content: '✓' !important;
  color: #ffffff !important;
  font-size: 9px !important;
  font-weight: 800 !important;
}

.task-chevron {
  color: #94a3b8 !important;
  font-size: 14px !important;
}

.spacio-plot-callout {
  position: absolute !important;
  top: 50% !important;
  right: calc(100% + 12px) !important;
  transform: translateY(-50%) !important;
  width: 220px !important;
  background: #1e293b !important;
  color: #ffffff !important;
  padding: 10px 12px !important;
  border-radius: 8px !important;
  font-size: 11px !important;
  line-height: 1.45 !important;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25) !important;
  pointer-events: none !important;
  z-index: 70 !important;
}

.callout-arrow {
  position: absolute !important;
  top: 50% !important;
  left: 100% !important;
  transform: translateY(-50%) !important;
  border-width: 6px !important;
  border-style: solid !important;
  border-color: transparent transparent transparent #1e293b !important;
}

/* Top CAD Transform Toolbar */
.top-transform-toolbar {
  position: absolute !important;
  top: 76px !important;
  left: 50% !important;
  transform: translateX(-50%) !important;
  background: rgba(17, 24, 39, 0.95) !important;
  backdrop-filter: blur(12px) !important;
  border-radius: 9999px !important;
  padding: 4px 10px !important;
  display: flex !important;
  align-items: center !important;
  gap: 3px !important;
  z-index: 50 !important;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35) !important;
  border: 1px solid rgba(255, 255, 255, 0.15) !important;
}

.trans-btn {
  background: transparent !important;
  border: none !important;
  color: #94a3b8 !important;
  width: 32px !important;
  height: 32px !important;
  border-radius: 6px !important;
  font-size: 14px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  cursor: pointer !important;
  transition: all 0.15s !important;
}

.trans-btn:hover {
  background: rgba(255, 255, 255, 0.15) !important;
  color: #ffffff !important;
}

.trans-btn.active {
  background: rgba(37, 99, 235, 0.4) !important;
  color: #93c5fd !important;
}

.trans-btn.danger:hover {
  background: rgba(239, 68, 68, 0.25) !important;
  color: #fca5a5 !important;
}

.trans-sep {
  width: 1px !important;
  height: 18px !important;
  background: rgba(255, 255, 255, 0.15) !important;
  margin: 0 4px !important;
}

/* Right Ribbon */
.spacio-right-ribbon {
  position: absolute !important;
  top: 76px !important;
  right: 16px !important;
  width: 40px !important;
  background: #ffffff !important;
  border-radius: 10px !important;
  padding: 6px 3px !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 3px !important;
  box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.08) !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  z-index: 50 !important;
}

.ribbon-icon-btn {
  width: 34px !important;
  height: 34px !important;
  border-radius: 6px !important;
  border: none !important;
  background: transparent !important;
  color: #475569 !important;
  font-size: 11px !important;
  font-weight: 700 !important;
  cursor: pointer !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  transition: all 0.15s !important;
  padding: 0 !important;
}

.ribbon-icon-btn:hover {
  background: #f1f5f9 !important;
  color: #0f172a !important;
}

.ribbon-icon-btn.active {
  background: #eff6ff !important;
  color: #2563eb !important;
  box-shadow: 0 0 0 1.5px #2563eb !important;
}

/* Bottom Building Proposal Action Ribbon */
.building-bottom-ribbon {
  position: absolute !important;
  bottom: 38px !important;
  left: 24px !important;
  right: 24px !important;
  display: flex !important;
  justify-content: space-between !important;
  align-items: center !important;
  z-index: 45 !important;
  pointer-events: none !important;
}

.ribbon-status-info {
  background: #ffffff !important;
  border-radius: 8px !important;
  padding: 6px 14px !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.1) !important;
  display: flex !important;
  align-items: center !important;
  gap: 10px !important;
  pointer-events: auto !important;
  font-size: 12px !important;
  font-weight: 600 !important;
  color: #1e293b !important;
}

.ribbon-actions-group {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  pointer-events: auto !important;
}

.ribbon-circle-btn {
  width: 34px !important;
  height: 34px !important;
  border-radius: 8px !important;
  background: #ffffff !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.1) !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  cursor: pointer !important;
  color: #334155 !important;
  font-size: 15px !important;
}

.ribbon-action-btn {
  background: #ffffff !important;
  border: 1px solid rgba(0, 0, 0, 0.08) !important;
  border-radius: 8px !important;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.1) !important;
  padding: 7px 12px !important;
  font-size: 12px !important;
  font-weight: 600 !important;
  color: #334155 !important;
  cursor: pointer !important;
  transition: all 0.15s !important;
}

.ribbon-action-btn:hover {
  background: #f8fafc !important;
  border-color: #cbd5e1 !important;
  color: #0f172a !important;
}

.ribbon-action-btn.primary {
  background: #2563eb !important;
  color: #ffffff !important;
  border-color: #2563eb !important;
}

.ribbon-action-btn.primary:hover {
  background: #1d4ed8 !important;
}

/* Statistics Table */
.stat-tabs-row {
  display: flex !important;
  gap: 3px !important;
  flex-wrap: wrap !important;
}

.stat-tab-btn {
  border: none !important;
  background: transparent !important;
  padding: 4px 8px !important;
  font-size: 11px !important;
  font-weight: 600 !important;
  color: #64748b !important;
  border-radius: 5px !important;
  cursor: pointer !important;
}

.stat-tab-btn.active, .stat-tab-btn:hover {
  background: #eff6ff !important;
  color: #2563eb !important;
}

.stat-controls-row {
  display: flex !important;
  justify-content: space-between !important;
  align-items: center !important;
  padding: 8px 14px !important;
  border-bottom: 1px solid #f1f5f9 !important;
  background: #ffffff !important;
}

.stat-unit-select {
  border: 1px solid #cbd5e1 !important;
  border-radius: 5px !important;
  font-size: 11px !important;
  padding: 3px 6px !important;
  color: #334155 !important;
  outline: none !important;
}

.stat-selection-label {
  font-size: 11px !important;
  color: #64748b !important;
  font-weight: 500 !important;
}

.stat-table {
  width: 100% !important;
  border-collapse: collapse !important;
  font-size: 12px !important;
}

.stat-table tr {
  border-bottom: 1px solid #f1f5f9 !important;
}

.stat-table tr:last-child {
  border-bottom: none !important;
}

.stat-table td {
  padding: 8px 14px !important;
}

.stat-name {
  color: #475569 !important;
  font-weight: 500 !important;
}

.stat-num {
  text-align: right !important;
  font-weight: 700 !important;
  color: #0f172a !important;
  font-variant-numeric: tabular-nums !important;
}

/* Master Scene Banner */
.master-scene-banner {
  position: absolute !important;
  top: 70px !important;
  left: 50% !important;
  transform: translateX(-50%) !important;
  background: #10b981 !important;
  color: #ffffff !important;
  padding: 6px 14px !important;
  border-radius: 20px !important;
  display: flex !important;
  align-items: center !important;
  gap: 12px !important;
  z-index: 55 !important;
  box-shadow: 0 4px 16px rgba(16, 185, 129, 0.35) !important;
}

.master-done-btn {
  background: #ffffff !important;
  color: #065f46 !important;
  font-weight: 700 !important;
  font-size: 11px !important;
  padding: 3px 10px !important;
  border: none !important;
  border-radius: 12px !important;
  cursor: pointer !important;
}
`;

const fullSpacioCss = baseCloneCss + '\n' + overlayRules;
const outPath = 'C:/3EH/rea_spacio/web/css/spacio.css';
fs.writeFileSync(outPath, fullSpacioCss, 'utf8');
console.log('Successfully created:', outPath, 'Bytes:', Buffer.byteLength(fullSpacioCss));
