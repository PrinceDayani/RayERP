import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_scope.dart';
import '../config/api_config.dart';
import '../l10n/l10n.dart';

Future<void> openWebPage(AppLocalizations l10n, String url) async {
  try {
    if (!await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication)) {
      AppScope.showMessage(l10n.couldNotOpenPage);
    }
  } on PlatformException {
    AppScope.showMessage(l10n.couldNotOpenPage);
  }
}

/// Privacy policy, terms and support; the app stores require the policy to be reachable in the app.
class LegalLinks extends StatelessWidget {
  const LegalLinks({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Wrap(
      alignment: WrapAlignment.center,
      children: [
        for (final (label, url) in [
          (l10n.privacyPolicy, ApiConfig.privacyUrl),
          (l10n.termsOfUse, ApiConfig.termsUrl),
          (l10n.support, ApiConfig.supportUrl),
        ])
          TextButton(onPressed: () => openWebPage(l10n, url), child: Text(label)),
      ],
    );
  }
}
