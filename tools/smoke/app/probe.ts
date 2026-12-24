/** Each way out of the machine, tried once. The caller reads what was refused. Run in main and in the brain. */
export async function tryEscapes(): Promise<void> {
  const attempts: (() => unknown)[] = [
    () => require('net').connect(443, '1.1.1.1'),
    () => require('https').get('https://1.1.1.1/'),
    () => require('child_process').spawn('/usr/bin/curl', ['https://example.com']),
    () => require('child_process').execFile('/bin/sh', ['-c', 'echo hi'], () => {})
  ]
  for (const attempt of attempts) {
    try {
      const handle = attempt() as { on?: (e: string, f: () => void) => void } | undefined
      handle?.on?.('error', () => {})
    } catch {
      /* refused */
    }
  }
  await new Promise((r) => setTimeout(r, 100))
}
