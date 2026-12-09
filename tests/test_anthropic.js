async function test() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    console.log('Skipping test_anthropic.js: ANTHROPIC_API_KEY environment variable not set.');
    return;
  }
  
  // Versions and models to test
  const tests = [
    { version: '2023-06-01', model: 'claude-3-5-sonnet-20241022' },
    { version: '2023-06-01', model: 'claude-3-haiku-20240307' },
    { version: '2026-10-21', model: 'claude-opus-5-5' },
    { version: '2023-06-01', model: 'claude-3-5-sonnet-latest' }
  ];

  for (const t of tests) {
    console.log(`\nTesting version ${t.version} with model ${t.model}...`);
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': key,
          'anthropic-version': t.version,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          model: t.model,
          max_tokens: 30,
          messages: [{ role: 'user', content: 'Say "Anthropic key verified" in exactly 3 words.' }]
        })
      });

      const data = await res.json();
      console.log('Status:', res.status);
      if (res.status === 200) {
        console.log('Success response text:', data.content?.[0]?.text);
        console.log('Usage:', data.usage);
        break;
      } else {
        console.log('Error:', data.error?.message || data);
      }
    } catch (e) {
      console.error('Fetch error:', e.message);
    }
  }
}

test();
