---
title: "Comprendre les modes de commerce"
lang: fr
status: candidate-preview
---

# Comprendre les modes de commerce

Manta peut présenter les achats personnels, les achats entreprise ou les deux. Choisissez l’expérience client séparément de la politique des nouvelles demandes entreprise.

<a id="profiles"></a>
## Trois expériences de boutique

| Expérience | Ce que le client peut faire |
| --- | --- |
| Particuliers (B2C) | Utiliser le catalogue, le panier et la finalisation personnels natifs. Le profil B2C de Manta n’expose pas d’espace entreprise. |
| Mixte B2C/B2B | Acheter personnellement ou sélectionner un espace entreprise autorisé. Une demande professionnelle en attente laisse les achats personnels disponibles. |
| Entreprises uniquement (B2B) | Se connecter et obtenir un rattachement entreprise actif avant d’acheter pour une entreprise. Le profil personnel reste accessible ; les achats personnels sont indisponibles. |

![Les expériences de boutique B2C, mixte et B2B utilisent des contextes d’achat personnel et entreprise distincts.](../../assets/core/commerce-fr.svg)

La présentation de la boutique, la politique de commerce backend et le rattachement entreprise remplissent des fonctions distinctes. [Voir en taille réelle](../../assets/core/commerce-fr.svg).

<a id="settings"></a>
## Où se trouvent les politiques

Le déploiement Manta fourni choisit son profil de boutique. Dans l’Admin, la page **Settings → Company commerce** de Core conserve le mode backend : `mixed` ou `b2b_only`. Ce réglage contrôle les accès Store et informe la présentation Admin. Dashboard est facultatif. L’opérateur de l’application aligne le profil de boutique avec la politique backend.

Les trois profils Manta ne sont pas trois valeurs du réglage de commerce Core. B2C est un profil de boutique ; la politique persistante Core a deux valeurs. Modifier la navigation seule ne peut accorder d’accès entreprise.

<a id="admission"></a>
## Choisir séparément l’admission

L’admission vaut `review`, `immediate` ou `invitation_only` et se configure dans **Invitations**. Une boutique mixte peut, par exemple, accepter immédiatement les commandes personnelles tout en examinant les demandes professionnelles. Un portail B2B peut exiger une invitation sans changer les rattachements entreprise existants.

[Gérer l’admission et les accès entreprise](accounts-access.md)

<a id="server-policy"></a>
## Politique backend et historique

En mode B2B uniquement, Core applique les restrictions d’achat personnel sur le serveur ainsi que dans la navigation de la boutique. Les points d’entrée de connexion, d’admission et d’invitation restent disponibles. Changer de mode de commerce n’efface ni historique personnel, ni entreprises, ni rattachements.


Le CLI Manta crée uniquement des applications B2B ou mixtes. Le profil personnel/B2C natif Medusa présenté ci-dessus explique le modèle de commerce sous-jacent ; ce n’est pas un troisième choix du CLI.
