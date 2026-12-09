const fs = require('fs');
const WebSocket = globalThis.WebSocket;

async function getPageWsUrl() {
  const http = require('http');
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9225/json', res => {
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => {
        const tabs = JSON.parse(body);
        const tab = tabs.find(t => t.type === 'page' && t.url.includes('8777')) || tabs[0];
        resolve(tab.webSocketDebuggerUrl);
      });
    }).on('error', reject);
  });
}

async function run() {
  const wsUrl = await getPageWsUrl();
  console.log('Connecting to:', wsUrl);
  const ws = new WebSocket(wsUrl);
  let id = 1;
  const callbacks = new Map();

  ws.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.id && callbacks.has(msg.id)) {
      callbacks.get(msg.id)(msg);
      callbacks.delete(msg.id);
    }
  };

  const send = (method, params = {}) => new Promise((resolve) => {
    const curId = id++;
    callbacks.set(curId, resolve);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await new Promise(r => { ws.onopen = r; });

  console.log('Reloading page...');
  await send('Page.reload');
  await new Promise(r => setTimeout(r, 2500));

  console.log('Opening ChatBot drawer...');
  await send('Runtime.evaluate', {
    expression: 'document.getElementById("dock-btn-chatbot")?.click();'
  });
  await new Promise(r => setTimeout(r, 800));

  const val = (r) => r.result?.result?.value;

  const drawerStatus = await send('Runtime.evaluate', {
    expression: 'JSON.stringify({ display: document.getElementById("drawer-chatbot")?.style.display, badge: document.getElementById("chat-key-badge")?.textContent })'
  });
  console.log('Drawer status:', val(drawerStatus));

  // Take screenshot 1: Drawer open with initial state
  const snap1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/56_rea_spacio_claude_chatbot_open.png', Buffer.from(snap1.result.data, 'base64'));
  console.log('Saved 56_rea_spacio_claude_chatbot_open.png');

  // Test 2: Set Claude API key to "sk-ant-test-architect" and save
  console.log('Setting Claude API Key in drawer...');
  await send('Runtime.evaluate', {
    expression: `
      const kInp = document.getElementById("claude-api-key");
      if (kInp) {
        kInp.value = "sk-ant-test-architect";
        document.getElementById("btn-save-claude-key")?.click();
      }
    `
  });
  await new Promise(r => setTimeout(r, 500));

  const keyBadge = await send('Runtime.evaluate', {
    expression: 'document.getElementById("chat-key-badge")?.textContent'
  });
  console.log('Badge after key save:', val(keyBadge));

  // Test 3: Click first quick action chip: "Make Tower 1 18 storeys with 3.4m floor heights and convert to Commercial Office"
  console.log('Clicking quick action chip: Make Tower 1 18 storeys...');
  await send('Runtime.evaluate', {
    expression: `
      const chips = Array.from(document.querySelectorAll('.chat-chip'));
      const chip1 = chips.find(c => (c.dataset.chatPrompt || '').includes('18 storeys'));
      console.log('Found chip1:', !!chip1);
      if (chip1) chip1.click();
    `
  });

  // Wait for response and model update
  console.log('Waiting for Claude response...');
  await new Promise(r => setTimeout(r, 2000));

  const chatMessages = await send('Runtime.evaluate', {
    expression: `
      Array.from(document.querySelectorAll('#chatbot-messages .chat-bubble, #chatbot-messages .chat-msg')).map(b => b.innerText.trim()).filter(Boolean).join('\\n---\\n')
    `
  });
  console.log('Chat messages:\n', val(chatMessages));

  // Check building 1 floors and use in 3D state
  const b1Info = await send('Runtime.evaluate', {
    expression: `
      JSON.stringify(window.masses().map(m => ({ name: m.name, floors: m.floors, use: m.use, ftf: m.ftf })))
    `
  });
  console.log('Current masses:', val(b1Info));

  // Take screenshot 2: Building modified to 18 storeys
  const snap2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/57_rea_spacio_claude_building_modified.png', Buffer.from(snap2.result.data, 'base64'));
  console.log('Saved 57_rea_spacio_claude_building_modified.png');

  // Test 4: Generative design on plot
  console.log('Sending generative design message: Generate a 3-building mixed-use option...');
  await send('Runtime.evaluate', {
    expression: `
      const inp = document.getElementById('chatbot-input');
      if (inp) inp.value = 'Generate a 3-building mixed-use option with 30,000 m2 GFA on this plot';
      sendChatMessage();
    `
  });

  console.log('Waiting for Claude generative design on plot...');
  await new Promise(r => setTimeout(r, 2500));

  const chatMessages2 = await send('Runtime.evaluate', {
    expression: `
      Array.from(document.querySelectorAll('#chatbot-messages .chat-bubble, #chatbot-messages .chat-msg')).map(b => b.innerText.trim()).filter(Boolean).slice(-4).join('\\n---\\n')
    `
  });
  console.log('Latest chat messages:\n', val(chatMessages2));

  const bGenInfo = await send('Runtime.evaluate', {
    expression: `
      JSON.stringify(window.masses().map(m => ({ name: m.name, floors: m.floors, use: m.use, ftf: m.ftf, base: m.base })))
    `
  });
  console.log('Generated masses on plot:', val(bGenInfo));

  // Take screenshot 3: 3-building generative design option
  const snap3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/58_rea_spacio_claude_generative_plot.png', Buffer.from(snap3.result.data, 'base64'));
  console.log('Saved 58_rea_spacio_claude_generative_plot.png');

  // Test 5: Click Undo button on the latest chat bubble
  console.log('Testing 1-click Undo in chat bubble...');
  await send('Runtime.evaluate', {
    expression: `
      const undoBtns = Array.from(document.querySelectorAll('.btn-chat-undo'));
      const lastUndo = undoBtns[undoBtns.length - 1];
      if (lastUndo) lastUndo.click();
    `
  });
  await new Promise(r => setTimeout(r, 600));

  const revertedMasses = await send('Runtime.evaluate', {
    expression: `
      JSON.stringify(window.masses().map(m => ({ name: m.name, floors: m.floors, use: m.use, ftf: m.ftf })))
    `
  });
  console.log('Masses after undo:', val(revertedMasses));

  const snap4 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/59_rea_spacio_claude_undo.png', Buffer.from(snap4.result.data, 'base64'));
  console.log('Saved 59_rea_spacio_claude_undo.png');

  ws.close();
}

run().catch(console.error);
