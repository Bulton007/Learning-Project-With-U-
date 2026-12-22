import 'package:material_ui/material_ui.dart';

import 'recovery.dart';
import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';

class Login extends StatefulWidget {
  final Store store;
  const Login(this.store, {super.key});
  @override
  State<Login> createState() => _LoginState();
}

class _LoginState extends State<Login> {
  bool register = false, busy = false, hidden = true;
  String name = '', email = '', password = '', error = '';
  bool verifying = false;
  String notice = '';

  @override
  void dispose() {
    if (verifying) widget.store.cancelVerification();
    super.dispose();
  }

  Future<void> submit() async {
    if (busy) return;
    if (!email.contains('@') ||
        password.isEmpty ||
        (register && (name.trim().isEmpty || password.length < 15))) {
      setState(
        () => error = register
            ? 'Enter your name, email and at least 15 password characters.'
            : 'Enter an email and password.',
      );
      return;
    }
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await widget.store.login(email, password, name: register ? name : null);
      if (!mounted) return;
      if (widget.store.needsVerification) {
        setState(() {
          password = '';
          verifying = true;
          busy = false;
        });
        return;
      }
      Navigator.pop(context);
    } on ApiError catch (e) {
      if (!mounted) return;
      if (widget.store.signedIn) {
        Navigator.pop(context);
        return;
      }
      setState(() {
        busy = false;
        error = e.status == 401
            ? 'Check your email and password.'
            : e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) => verifying
      ? Recovery(widget.store, email.trim(), verify: true)
      : PopScope(
          canPop: !busy,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              heading(
                context,
                register ? 'Create account' : 'Sign in',
                busy: busy,
              ),
              space,
              if (widget.store.api case Gateway client) ...[
                Text(
                  'Store · ${client.base.origin}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                space,
              ],
              if (register) ...[
                TextField(
                  key: const ValueKey('name'),
                  decoration: const InputDecoration(labelText: 'Your name'),
                  enabled: !busy,
                  onChanged: (v) => name = v,
                ),
                space,
              ],
              TextField(
                key: const ValueKey('email'),
                decoration: const InputDecoration(labelText: 'Email'),
                keyboardType: TextInputType.emailAddress,
                autocorrect: false,
                enabled: !busy,
                onChanged: (v) => email = v,
              ),
              space,
              TextField(
                key: ValueKey('password$notice'),
                enabled: !busy,
                obscureText: hidden,
                autocorrect: false,
                enableSuggestions: false,
                decoration: InputDecoration(
                  labelText: 'Password',
                  helperText: register ? 'Use 15–128 characters' : null,
                  suffixIcon: IconButton(
                    tooltip: hidden ? 'Show password' : 'Hide password',
                    onPressed: () => setState(() => hidden = !hidden),
                    icon: Icon(
                      hidden
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined,
                    ),
                  ),
                ),
                onChanged: (v) => password = v,
                onSubmitted: (_) => submit(),
              ),
              if (notice.isNotEmpty) Text(notice),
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
                  onPressed: submit,
                  child: Text(register ? 'Register and sign in' : 'Continue'),
                ),
                if (!register)
                  TextButton(
                    onPressed: () async {
                      final changed = await panel<bool>(
                        context,
                        Recovery(widget.store, email.trim()),
                      );
                      if (mounted && changed == true)
                        setState(() {
                          password = '';
                          notice = 'Password updated. Sign in again.';
                          error = '';
                        });
                    },
                    child: const Text('Forgot password?'),
                  ),
                TextButton(
                  onPressed: () => setState(() {
                    register = !register;
                    error = '';
                    name = '';
                  }),
                  child: Text(
                    register ? 'Already registered? Sign in' : 'Create account',
                  ),
                ),
              ],
            ],
          ),
        );
}
