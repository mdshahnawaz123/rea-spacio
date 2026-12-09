async function test() {
  const payload = {
    provider: 'gemini',
    api_key: process.env.GEMINI_API_KEY || 'DUMMY_KEY_FOR_TESTS',
    model: 'gemini-3.5-flash-lite',
    message: 'Generate a new 3-building mixed-use scheme on the plot: residential tower, office block, and retail podium.',
    history: [],
    state: {
      plot: [[0, 0], [120, 0], [120, 90], [0, 90]],
      buildable: [[6, 6], [114, 6], [114, 84], [6, 84]],
      buildings: [],
      metrics: { plot_area_m2: 10800, gfa_m2: 0, far: 0 }
    }
  };

  console.log('Sending generative design request to http://127.0.0.1:8777/api/ai/chat...');
  const res = await fetch('http://127.0.0.1:8777/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  console.log('Status:', res.status);
  console.log('Generative Response:\n', JSON.stringify(data, null, 2));
}

test().catch(console.error);
