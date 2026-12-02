# Choisir le chemin d'intégration

[Référence](index.md) · [Adoption](adoption.md) · [API exacte](api.md) · [Extensions exactes](extensions.md) · [Exemples exécutables](use-cases.md)

Cette carte oriente vers le contrat commun ; les champs, schémas et réponses restent définis dans API/extensions. Les IDs proviennent des réponses de l'application cible. Ne pas reprendre les IDs d'un exemple ou d'une autre installation.

## Décider avant de coder

Écrire quatre éléments pour le besoin : **résultat attendu**, **acteur** (Customer acheteur, User marchand ou système autorisé), **compte** (personnel ou Company précise) et **politique commerciale** (publique, sur admission, audiences de prix/promotions). Identifier ensuite ce qui relève de Core, de l'application ou d'un add-on avec la [grille d'adoption](adoption.md).

| Besoin | Entrée à choisir | Contrat / exemple |
| --- | --- | --- |
| Achat personnel | Routes Store natives, sans marqueurs B2B ; aucun rattachement artificiel à Company. | [Effets sur les routes natives](api.md), [personnel/A/B](use-cases.md). |
| Ouvrir un compte depuis le Store | Customer authentifié : `POST /store/b2b/me/companies`, puis utiliser la Company retournée. Cette ouverture rattache le seul Customer courant. | [Compte et catalogue](api.md), [première ouverture et checkout](use-cases.md). |
| Préparer une Company sur décision marchande | User autorisé : `POST /admin/b2b/companies`, puis `POST /admin/b2b/companies/:company_id/buyers` avec un Customer natif existant. | [API Admin](api.md), [quickstart](index.md). |
| Retrouver les comptes du Customer | `GET /store/b2b/me/companies` paginé ; choisir un ID retourné pour le parcours. | [API](api.md). |
| Acheter pour une Company existante | Routes `/store/b2b/companies/:company_id` : produits → panier → lignes → livraison → session paiement → complete → détail Order. | [Parcours complet Store](use-cases.md), schémas [API](api.md). |
| Reprendre le panier d'un collègue | `GET C/carts`, puis routes du panier sous la même Company ; l'acteur courant doit rester membre. `C` est le préfixe Company ci-dessus. | [API panier](api.md), cas partagé/révocation [use cases](use-cases.md). |
| Créer une commande marchande | `POST /admin/b2b/orders` ; `customer_id` est facultatif, contact explicite. Cela ne réalise pas un encaissement. | [Quickstart](index.md), [API](api.md). |
| Préparer un Draft attribué | `POST /admin/b2b/draft-orders`, puis cycle d'édition/conversion natif adapté. Ne pas recréer un moteur Draft. | [API](api.md), [cycle natif](native-api.md). La négociation bilatérale requiert un add-on. |
| Cibler un tarif ou une promotion | CompanyGroups + audiences `/admin/b2b/price-lists/:id/audience` ou `/admin/b2b/promotions/:id/audience` ; groupes et règles natifs choisis explicitement. | [API audiences](api.md), [contexte commercial](overview.md), scénario [use cases](use-cases.md). |
| Ajouter une route Store propre | Autoriser le Customer courant, puis `requireCompany` / `requireCart` / `readCompanyOrder` selon la ressource ; garder le périmètre à toutes les étapes. | Signatures et exemple [extensions](extensions.md), contrôles [sécurité](security.md). |
| Importer ou orchestrer côté backend | Après autorisation User/système : `createCompanyOrderWorkflow` ou `createCompanyDraftOrderWorkflow` depuis `@mantajs/core/workflows` ; contexte courant via `getCompanyCommercialContext` si nécessaire. | [Workflows publics](extensions.md). Ne pas exposer ces primitives directement au Store. |
| Refuser un achat selon une règle locale | Extension `validatePurchase` déclarée dans `options.extensions` (`@mantajs/core/extensions`) ; elle refuse seulement, sous le verrou checkout et avant création Order/Draft. | [Contrat et exemple embarqués](extensions.md#enregistrement), avec `validatePurchase`, configuration et invariants de refus lisibles hors ligne. |
| Ajouter un attribut de prix/promotion | Extension `commercialContext` avec `commercial_keys` déclarées ; même valeur dans les chemins prix et promotion, jamais pour B2C. | [Contrat d'extension](extensions.md). |
| Réagir aux changements métier | Subscriber Medusa sur `B2BEvents` (`b2b.company.*`, `b2b.buyer.*`, …), idempotent sur `event_id`, après commit. | [Événements](extensions.md#événements-métier-versionnés). |
| Construire une liste ou un export | Routes B2B existantes, ou `selectCompanyOrders` / `selectCompanyCarts` après autorisation ; filtrer avant count/pagination. | [Extensions](extensions.md), [exploitation](operations.md). |

## Séquence minimale selon le résultat

1. Installer l'archive exacte, aligner les peers, appliquer les deux patchs natifs actifs 2.23.1, migrer et démarrer selon [installation](installation.md). Préparer seulement les ressources natives nécessaires au parcours : région/devise, canal/clé, produit/stock, livraison/provider si checkout.
2. Pour le parcours marchand, suivre le [README](index.md) : Company → Buyer → Order. Pour le parcours Store, suivre [l'exemple Store](use-cases.md) : ouverture Company → catalogue → Cart → livraison/paiement → Order. Si le compte existe, partir de `GET /store/b2b/me/companies` ; ne pas le recréer.
3. Vérifier le détail Order et ses effets natifs, puis un refus tiers, autre Company et révocation avec token conservé. Vérifier aussi la voie native personnelle et les listes/export affectés.
4. Ajouter uniquement la politique ou l'extension demandée. Rejouer ses accès directs, listes, mutations, paiements et exports ; un contrôle du seul écran ne ferme pas les API concurrentes.

Un panier peut être créé sans contact final. Renseigner explicitement l'e-mail de réception et le téléphone de livraison avant session/finalisation ; le Customer connecté n'est pas le contact par défaut. Pour une création marchande sans `customer_id`, conserver l'absence de Customer et vérifier les coordonnées de la transaction.

## Pièges à éviter

- **Contact ≠ Customer** : ne pas créer de personne fictive pour une boîte de réception, ni déduire les droits d'un e-mail.
- **CompanyGroup ≠ permission** : l'audience commerciale ne donne pas accès aux autres comptes ; aucune priorité universelle « Company > groupe > public » n'est ajoutée.
- **Sales channel ≠ autorisation** : une clé couvrant un canal ne prouve pas l'appartenance ni l'admission revendeur. Une politique privée couvre aussi les routes natives et l'ouverture Store Company.
- **Starter ≠ option Core** : conserver `options: {}`, ou `{ extensions: [...] }` pour enregistrer des extensions. Les noms des cinq recettes et leurs flags applicatifs ne sont pas des paramètres Core.
- **Extension ≠ autorisation** : une extension ne peut que refuser ; elle n'accorde ni accès ni avantage. Les écritures CRUD directes sur le service restent privilégiées et n'émettent pas d'événement métier : passer par les méthodes métier.
- **Helper ≠ garde universelle** : `getCompanyCommercialContext`, `getCart`, sélections et CRUD sont privilégiés. Omettre `customer_id` sur une lecture qui le permet réserve l'appel au backend déjà autorisé ; ne pas y injecter une identité libre du corps client.
- **Pagination ≠ collecte globale d'IDs** : utiliser les sélecteurs bornés et leurs filtres avant pagination/count. Ne pas collecter `companyOrderIds()` pour alimenter une liste, puis filtrer une page en mémoire ; ne pas partager une liste d'IDs globale entre comptes.
- **Provenance ≠ droits courants** : le créateur ou l'initiateur d'une Order n'accorde pas un accès après révocation ; le collègue qui reprend n'efface pas la provenance. Un filtre `customer_id` natif ne signifie pas « acteur de placement ».

Compiler les imports depuis le package installé et relire [compatibilité](compatibility.md) avant d'annoncer le résultat. Toute aide nécessaire hors référence embarquée est un défaut documentaire à consigner, pas un endpoint à inventer.
