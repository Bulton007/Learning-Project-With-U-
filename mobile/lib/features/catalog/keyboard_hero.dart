import 'package:material_ui/material_ui.dart';

const keyboardStyles = [
  ('Lilac frost', Color(0xffbca5ff), 'orbit-lilac.webp'),
  ('Carbon lime', Color(0xff383e4e), 'orbit-carbon.webp'),
  ('Peach cream', Color(0xffffaf91), 'orbit-peach.webp'),
];

class KeyboardHero extends StatefulWidget {
  final VoidCallback openStudio;
  const KeyboardHero(this.openStudio, {super.key});

  @override
  State<KeyboardHero> createState() => _KeyboardHeroState();
}

class _KeyboardHeroState extends State<KeyboardHero> {
  int selected = 0;

  @override
  Widget build(BuildContext context) {
    final (name, color, file) = keyboardStyles[selected];
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 13),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(26),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            const Color(0xff16132c),
            const Color(0xff392461),
            Color.lerp(const Color(0xff3f216a), color, .4)!,
          ],
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Build your\nperfect setup.',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 26,
                    height: 1.06,
                    letterSpacing: -1,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: Colors.white.withValues(alpha: .17),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                ),
                onPressed: widget.openStudio,
                child: const Text('3D Studio'),
              ),
            ],
          ),
          // The original Studio render has transparency, so it sits directly
          // on the theme's glow without a rectangular photo background.
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 190),
              child: Image.asset(
                'assets/catalog/$file',
                key: ValueKey(file),
                semanticLabel: 'Orbit 75 keyboard concept in $name',
                fit: BoxFit.contain,
              ),
            ),
          ),
          Wrap(
            spacing: 4,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              for (final (index, style) in keyboardStyles.indexed)
                Semantics(
                  button: true,
                  selected: selected == index,
                  child: IconButton(
                    tooltip: style.$1,
                    onPressed: () => setState(() => selected = index),
                    icon: Container(
                      height: 25,
                      width: 25,
                      decoration: BoxDecoration(
                        color: style.$2,
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: selected == index
                              ? Colors.white
                              : Colors.white54,
                          width: selected == index ? 3 : 1,
                        ),
                      ),
                    ),
                  ),
                ),
              Text(
                'Orbit 75 · $name',
                style: const TextStyle(
                  fontSize: 12,
                  color: Colors.white,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
