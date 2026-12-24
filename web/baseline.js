// The only page allowed to talk to the RPC directly, and only when the button is pressed.
// It never touches the wallet key: all queries are about the zero address.
import { createWallet } from '../src/core/wallet.js';
import { echoIp } from '../src/core/session.js';
import { latencyRows, maskIp } from '../src/core/report.js';

const $ = (id) => document.getElementById(id);
$('measure').onclick = async () => {
  $('measure').disabled = true;
  $('out').textContent = 'Measuring the direct connection. This takes a few seconds.';
  const flows = [];
  const record = (f) => flows.push(f);
  const direct = window.fetch.bind(window);
  try {
    const ip = await echoIp(direct, record);
    const wallet = createWallet({ fetchFn: direct, account: { address: '0x0000000000000000000000000000000000000000' }, record });
    for (let round = 0; round < 3; round += 1) {
      await wallet.status();
      await wallet.opbnbStatus();
    }
    localStorage.setItem('sealwire.baseline', JSON.stringify({ ip, flows, measuredAt: new Date().toISOString() }));
    $('out').textContent = [`direct IP (masked): ${maskIp(ip)}`, ...latencyRows(flows).map((l) => `${l.flow}: ${l.mixnetMs} ms`), '', 'Saved. Go back and run a session.'].join('\n');
  } catch (error) {
    $('out').textContent = `failed: ${error.message}`;
    $('measure').disabled = false;
  }
};
