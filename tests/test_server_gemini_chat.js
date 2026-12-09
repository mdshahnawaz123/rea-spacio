async function test() {
  const payload = {
    provider: 'gemini',
    api_key: process.env.GEMINI_API_KEY || 'DUMMY_KEY_FOR_TESTS',
    model: 'gemini-3.5-flash-lite',
    message: 'Change Tower A to 22 storeys and change its use to office.',
    history: [],
    state: {
      plot: [[0, 0], [100, 0], [100, 80], [0, 80]],
      buildable: [[5, 5], [95, 5], [95, 75], [5, 75]],
      buildings: [
        { id: 'bld-1', name: 'Tower A', use: 'residential', floors: 18, ftf: 3.2, base: 0, outer: [[10, 10], [40, 10], [40, 35], [10, 35]] },
        { id: 'bld-2', name: 'Building 2', use: 'residential', floors: 12, ftf: 3.2, base: 0, outer: [[50, 10], [80, 10], [80, 35], [50, 35]] }
      ],
      metrics: { plot_area_m2: 8000, gfa_m2: 18000, far: 2.25 }
    }
  };

  console.log('Sending chat request to http://127.0.0.1:8777/api/ai/chat...');
  const res = await fetch('http://127.0.0.1:8777/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  console.log('Status:', res.status);
  console.log('Server response:\n', JSON.stringify(data, null, 2));
}

test().catch(console.error);
