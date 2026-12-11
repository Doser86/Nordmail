// SMTP-testserver: tar imot e-post og leverer den til testkontoens innboks via IMAP
const { SMTPServer } = require('smtp-server');
const { ImapFlow } = require('imapflow');
const fs = require('fs');
const server = new SMTPServer({
  secure: false, authOptional: false, allowInsecureAuth: true, disabledCommands: ['STARTTLS'],
  onAuth(auth, _s, cb) { if (auth.username === 'test@nordmail.test' && auth.password === 'testpass') cb(null, { user: auth.username }); else cb(new Error('Feil passord')); },
  onData(stream, session, cb) {
    const chunks = []; stream.on('data', (c) => chunks.push(c));
    stream.on('end', async () => {
      const raw = Buffer.concat(chunks);
      fs.writeFileSync('/tmp/smtp-last.eml', raw);
      fs.appendFileSync('/tmp/smtp-log.txt', `RCPT ${session.envelope.rcptTo.map((r) => r.address).join(',')} BYTES ${raw.length}\n`);
      if (session.envelope.rcptTo.some((r) => r.address === 'test@nordmail.test')) {
        const c = new ImapFlow({ host: '127.0.0.1', port: 1143, secure: false, auth: { user: 'test@nordmail.test', pass: 'testpass' }, logger: false });
        await c.connect(); await c.append('INBOX', raw, []); await c.logout();
      }
      cb();
    });
  },
});
server.listen(2525, '127.0.0.1', () => console.log('smtp klar'));
