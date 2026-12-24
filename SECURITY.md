# Security

Otty can see what you highlight, reads files you give it and changes things on your Mac after you say yes, so a security problem matters more here than in most apps.

**Found one?** Please don't open a public issue. Use **Report a vulnerability** on this repository's Security tab, and say what you did, what happened, and which version of Otty and macOS you have.

Only the newest release gets fixes. Otty updates itself, so that's the one to test.

What we'd most like to hear about:
- words in a page, a mail, a file or a calendar that make Otty do something its user didn't ask for
- anything that leaves the Mac while Otty is set to stay on it, or that isn't listed in *What left your Mac*
- a change made without its card, or outside the folders the user picked
- a key, a password or a chat that can be read from outside Otty

How Otty is built to prevent these is in [CLAUDE.md](CLAUDE.md) and [docs/RULES.md](docs/RULES.md), with the test behind each rule.
