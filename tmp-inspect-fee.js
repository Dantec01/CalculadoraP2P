(async () => {
  const payload = {
    page: 1,
    rows: 1,
    payTypes: [],
    asset: 'USDT',
    tradeType: 'SELL',
    fiat: 'BOB',
    merchantCheck: false,
    publisherType: null
  };

  const res = await fetch('http://127.0.0.1:8787/api/p2p', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const j = await res.json();
  const item = (j.data && j.data[0]) || {};
  console.log('top-level:', Object.keys(item));
  console.log('adv keys:', Object.keys(item.adv || {}));
  console.log('advertiser keys:', Object.keys(item.advertiser || {}));

  const possible = ['fee', 'commission', 'rate', 'serviceCharge', 'transactionFee'];
  const allText = JSON.stringify(item).toLowerCase();
  console.log('contains fee keywords?', possible.filter(k => allText.includes(k.toLowerCase())));
})();
