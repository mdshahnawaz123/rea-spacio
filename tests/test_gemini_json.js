async function run() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    console.log('Skipping test_gemini_json.js: GEMINI_API_KEY environment variable not set.');
    return;
  }
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(key);

  const payload = {
    systemInstruction: { parts: [{ text: 'You are an architect. Output only valid JSON with "reply" and "action_type": "advisory".' }] },
    contents: [{ role: 'user', parts: [{ text: 'Can you design a tower on the plot?' }] }],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const d = await res.json();
  console.log('Status:', res.status);
  console.log('Gemini JSON Response:\n', JSON.stringify(d, null, 2));
}

run().catch(console.error);
