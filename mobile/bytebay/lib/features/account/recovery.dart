import 'package:material_ui/material_ui.dart';

import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';

class Recovery extends StatefulWidget {
  final Store store;
  final String initialEmail;
  final bool verify;
  const Recovery(
    this.store,
    this.initialEmail, {
    this.verify = false,
    super.key,
  });

  @override
  State<Recovery> createState() => _RecoveryState();
}

class _RecoveryState extends State<Recovery> {
  late String email = widget.initialEmail;
  String code = '', password = '', confirmation = '', error = '';
  bool busy = false, sent = false;

  Future<void> run({bool resend = false}) async {
    if (busy) return;
    final sending = !sent || resend;
    if (!email.contains('@')) {
      setState(() => error = 'Enter your email address.');
      return;
    }
    if (!sending) {
      if (!RegExp(r'^[0-9]{8}$').hasMatch(code)) {
        setState(() => error = 'Enter the eight-digit code.');
        return;
      }
      if (!widget.verify &&
          (password.length < 15 ||
              password.trim().isEmpty ||
              password != confirmation)) {
        setState(
          () => error = 'Enter matching passwords with at least 15 characters.',
        );
        return;
      }
    }
    setState(() {
      busy = true;
      error = '';
    });
    try {
      if (widget.verify) {
        await widget.store.verifyEmail(sending ? null : code);
      } else {
        await widget.store.api.request(
          sending ? 'auth/forgot' : 'auth/reset',
          method: 'POST',
          body: {
            'email': email.trim(),
            if (!sending) ...{'code': code, 'password': password},
          },
        );
      }
      if (!mounted) return;
      if (sending) {
        setState(() {
          busy = false;
          sent = true;
        });
      } else if (widget.verify) {
        Navigator.pop(context);
      } else {
        Navigator.pop(context, true);
      }
    } on ApiError catch (e) {
      if (!mounted) return;
      if (widget.store.signedIn && widget.verify) {
        Navigator.pop(context);
        return;
      }
      setState(() {
        busy = false;
        error = e.status == 400 && sent
            ? 'Check the latest code or request a new one.'
            : e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        heading(
          context,
          widget.verify
              ? 'Verify email'
              : sent
              ? 'Reset password'
              : 'Forgot password?',
          busy: busy,
        ),
        space,
        if (widget.verify)
          Text(email)
        else if (!sent)
          TextFormField(
            initialValue: email,
            enabled: !busy,
            keyboardType: TextInputType.emailAddress,
            autocorrect: false,
            autofillHints: const [AutofillHints.email],
            decoration: const InputDecoration(labelText: 'Recovery email'),
            onChanged: (s) => email = s,
          ),
        if (sent) ...[
          Text(
            widget.verify
                ? 'Check your inbox. The code expires in 10 minutes.'
                : 'If this account is eligible, a code is on its way. It expires in 10 minutes.',
          ),
          space,
          TextField(
            enabled: !busy,
            keyboardType: TextInputType.number,
            maxLength: 8,
            autofillHints: const [AutofillHints.oneTimeCode],
            decoration: const InputDecoration(labelText: 'Email code'),
            onChanged: (s) => code = s.trim(),
          ),
          if (!widget.verify) ...[
            space,
            TextField(
              enabled: !busy,
              obscureText: true,
              enableSuggestions: false,
              autocorrect: false,
              maxLength: 128,
              decoration: const InputDecoration(
                labelText: 'New password',
                helperText: 'Use 15–128 characters',
              ),
              onChanged: (s) => password = s,
            ),
            space,
            TextField(
              enabled: !busy,
              obscureText: true,
              enableSuggestions: false,
              autocorrect: false,
              maxLength: 128,
              decoration: const InputDecoration(
                labelText: 'Confirm new password',
              ),
              onChanged: (s) => confirmation = s,
            ),
            const Text('Resetting your password signs you out everywhere.'),
          ],
        ],
        if (error.isNotEmpty)
          Text(
            error,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        space,
        if (busy)
          loading
        else ...[
          FilledButton(
            onPressed: () => run(),
            child: Text(
              !sent
                  ? (widget.verify ? 'Send email code' : 'Send reset code')
                  : widget.verify
                  ? 'Confirm email'
                  : 'Reset password',
            ),
          ),
          if (sent)
            TextButton(
              onPressed: () => run(resend: true),
              child: const Text('Resend code'),
            ),
        ],
      ],
    ),
  );
}
