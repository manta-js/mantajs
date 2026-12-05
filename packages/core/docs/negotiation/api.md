# API HTTP

Toutes les routes ci-dessous sont livrées par ce candidat. `company_id` est un ID Company réel ; `quote_id`/`proposition_id` désignent le même dossier. Authentification et refus : [sécurité](security.md). Le corps, les contraintes et réponses détaillés de transfert, suivi et confirmation sont dans la [référence](reference.md).

Les collections historiques sous une Company renvoient au plus100dossiers, triés par création décroissante. Les nouvelles tables globales documentées ci-dessous fournissent filtres, tri et pagination avant calcul du compteur. Les messages disposent de leur pagination spécifique. Une route `quotes` ajoute des clés `quote`/`quotes` aux clés historiques. Les réponses d'erreur utilisent MedusaError ; ne pas supposer que tous les conflits métier historiques répondent HTTP 409 : certaines validations héritées utilisent INVALID_DATA.

Sur Medusa 2.23.1, une erreur `CONFLICT` passe par le gestionnaire HTTP natif : statut409, `type:"conflict"`, `code:"invalid_state_error"` et message générique natif. Les noms métier tels que `commercial_revision_conflict`, `draft_edit_pending` et `proposition_busy` cités dans cette documentation identifient les diagnostics internes ; ne pas brancher un client HTTP sur leur présence dans le JSON. Relire le dossier, sa révision et l’état du draft après conflit. Les codes des autres types d’erreur restent soumis à leur gestionnaire natif ; par exemple le refus400 `NOT_ALLOWED` du minimum d’achat conserve `purchase_minimum_not_met`.

## Transfert recommandé pour le parcours panier

Variables : `BASE_URL`, `COMPANY_ID`, `CART_ID`, `CUSTOMER_TOKEN`, `PUBLISHABLE_KEY` sont fournies par votre application de test. Ne pas transmettre un token dans l'URL. D'abord lire :

```sh
curl "$BASE_URL/store/b2b/companies/$COMPANY_ID/carts/$CART_ID/transfer-preview" \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" \
  -H "x-publishable-api-key: $PUBLISHABLE_KEY"
```

Ensuite substituer les IDs et le fingerprint effectivement retourné dans `transfer.json` :

```json
{"cart_id":"cart_example","intent":"quote","expected_fingerprint":"fingerprint_from_preview","message":"Proposez vous un tarif pour cette quantité ?"}
```

```sh
curl -X POST "$BASE_URL/store/b2b/companies/$COMPANY_ID/cart-transfers" \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" \
  -H "x-publishable-api-key: $PUBLISHABLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: quote-request-example-0001" \
  --data-binary @transfer.json
```

Persister une nouvelle clé 16–128 caractères par intention, puis réutiliser exactement clé et corps après interruption. Avec un autre corps, le même identifiant est refusé `idempotency_key_reused`. `201` est le premier succès, `200` un replay, `202` une reprise en cours avec Retry-After. Les erreurs de transfert ont les diagnostics internes décrits dans la référence et l’enveloppe HTTP ci-dessus ; un tiers reçoit un refus et aucun dossier public. La route historique `POST .../quotes {cart_id,message?}` fait une copie indépendante : elle ne remplace pas ce protocole.

## Inventaire des méthodes et chemins

Cet inventaire identifie les méthodes et alias ; les schémas et validations se lisent avec les corps d’actions ci-dessous, la [référence des transferts et du suivi](reference.md), les [documents](documents.md) et la [notification transactionnelle](delivery.md). La façade d’édition délègue les schémas natifs épinglés à Medusa 2.23.1 et ajoute ses contrôles de Company/révision. L’inventaire seul ne prouve ni le comportement ni l’intégration : leurs résultats et limites figurent dans la [matrice de qualification](compatibility.md).

| Méthodes | Chemin |
| --- | --- |
| GET | /admin/b2b/companies/:company_id/cart-transfers/:transfer_id |
| POST | /admin/b2b/companies/:company_id/cart-transfers |
| GET | /admin/b2b/companies/:company_id/carts/:cart_id/transfer-preview |
| GET | /admin/b2b/companies/:company_id/propositions/:proposition_id/follow-up/journal |
| GET | /admin/b2b/companies/:company_id/propositions/:proposition_id/follow-up |
| GET | /admin/b2b/companies/:company_id/propositions/:proposition_id/notes |
| POST | /admin/b2b/companies/:company_id/propositions/:proposition_id/publish |
| GET | /admin/b2b/companies/:company_id/propositions/:proposition_id |
| POST | /admin/b2b/companies/:company_id/propositions/:proposition_id/withdraw |
| GET | /admin/b2b/companies/:company_id/propositions |
| GET | /admin/b2b/companies/:company_id/quotes/:quote_id/follow-up/journal |
| GET | /admin/b2b/companies/:company_id/quotes/:quote_id/follow-up |
| GET | /admin/b2b/companies/:company_id/quotes/:quote_id/messages |
| GET | /admin/b2b/companies/:company_id/quotes/:quote_id/notes |
| POST | /admin/b2b/companies/:company_id/quotes/:quote_id/publish |
| POST | /admin/b2b/companies/:company_id/quotes/:quote_id/reject |
| GET | /admin/b2b/companies/:company_id/quotes/:quote_id |
| POST | /admin/b2b/companies/:company_id/quotes/:quote_id/withdraw |
| GET | /admin/b2b/companies/:company_id/quotes |
| GET | /admin/b2b/quote-settings |
| GET | /store/b2b/companies/:company_id/cart-transfers/:transfer_id |
| POST | /store/b2b/companies/:company_id/cart-transfers |
| GET | /store/b2b/companies/:company_id/carts/:cart_id/transfer-preview |
| POST | /store/b2b/companies/:company_id/propositions/:proposition_id/confirm |
| POST | /store/b2b/companies/:company_id/propositions/:proposition_id/request-change |
| GET | /store/b2b/companies/:company_id/propositions/:proposition_id |
| GET | /store/b2b/companies/:company_id/propositions |
| POST | /store/b2b/companies/:company_id/quotes/:quote_id/confirm |
| GET | /store/b2b/companies/:company_id/quotes/:quote_id/messages |
| POST | /store/b2b/companies/:company_id/quotes/:quote_id/reject |
| POST | /store/b2b/companies/:company_id/quotes/:quote_id/request-change |
| GET | /store/b2b/companies/:company_id/quotes/:quote_id |
| GET | /store/b2b/companies/:company_id/quotes |
| GET | /store/b2b/quote-settings |


## Tables commerciales et drafts natifs

Ces routes Admin nécessitent une session User Medusa. Aucun Company ID reçu du navigateur ne remplace le lien serveur du draft. Les routes Store gardent leur contrôle Buyer/Company. L’API native B2C ne donne pas accès aux drafts Company.

| Méthode et chemin | Contrat |
| --- | --- |
| GET `/admin/b2b/sales-proposals` | Origine merchant, stage différent de preparation ; `{propositions,sales_proposals,count,offset,limit}` |
| GET `/admin/b2b/quote-requests` | Même moteur, origine customer ; `{propositions,quote_requests,count,offset,limit}` |
| GET sur une collection `/:id` | `{proposition}` avec company, stage, engaged_at, revision_in_progress, contact, delivery.email_enabled |
| GET sur une collection `/:id/print` | Seulement snapshot publié, révision publiée et Company ; aucune note privée ni révision de travail |
| Core — GET `/admin/b2b/carts` | `{carts,count,offset,limit}` ; Company et purchase_state calculés côté serveur |
| Core — GET `/admin/b2b/carts/:id` | `{cart}` avec Company et état du transfert |
| GET `/admin/b2b/draft-orders/:id/proposal` | `{proposition:null ou {id,revision,status},draft_version}` ; observation pour l’action de partage |
| POST sur ce même chemin | `{draft_version?,revision?,expires_at?}` ; adopte le draft Company existant puis publie, sans créer/remplacer l’Order |

Collections commerciales : `offset>=0`, `limit=1..100` (20 par défaut), `q` (200 caractères), `company_id`, `status`, `stage=negotiation|ordered|closed`, `order=created_at|-created_at`, `expected_actor=merchant|customer`. Le filtre et le compteur précèdent la pagination ; recherche Company/native ID/contact sans plafond arbitraire de1000 entreprises. Carts accepte offset, limit, q, company_id. Les préparations restent dans la table native Draft orders ; les dossiers engagés en sont exclus avant le calcul du compteur, même lorsqu’une révision est en draft.

`draft_version` reste facultatif dans le schéma HTTP pour les intégrations existantes. Les interfaces fournies et toute intégration qui publie une version observée doivent envoyer la valeur retournée par GET : si elle diffère de la version native courante, le serveur refuse la publication. Omettre ce champ ne fournit pas cette protection contre une modification native depuis l’observation.

La révision attendue est obligatoire pour republier une proposition existante non publiée. Une révision ou version native différente retourne409 `commercial_revision_conflict`. Le premier partage d’un draft non encore adopté peut omettre revision. Une proposition déjà publiée peut être relue par le même POST sans nouvel effet ; changer son expiration demande une révision. Une édition native pending/requested empêche la publication409 `draft_edit_pending` : sauvegarder ou annuler l’édition native d’abord.

### Façade des éditeurs Medusa

Préfixe : `/admin/b2b/negotiations/:negotiation_id/native`. Les schémas de requêtes et handlers natifs de l’hôte Medusa2.23.1 sont réutilisés ; la provenance historique de certains assets Admin2.22 ne change pas la version de l’API hôte. Les identifiants proposition, native Order et Company sont recoupés à chaque appel.

- GET `/orders/:id`, `/orders/:id/preview`, `/orders/:id/changes`, `/orders/:id/shipping-options`.
- GET/POST `/draft-orders/:id` ; changement d’adresse exclusivement par une adresse Company, contact transactionnel et metadata autorisées.
- POST/DELETE `/draft-orders/:id/edit`, POST `/edit/request`, POST `/edit/confirm`.
- POST `/edit/items`, POST `/edit/items/item/:item_id`, POST/DELETE `/edit/items/:action_id`.
- POST/DELETE `/edit/promotions`, POST `/edit/shipping-methods`, POST/DELETE `/edit/shipping-methods/method/:method_id` et `/edit/shipping-methods/:action_id` (tous sous le chemin draft précédent).

Toute écriture exige `x-b2b-proposition-revision` entier positif ; réponse `proposition_revision` et en-tête `X-B2B-Proposition-Revision`. Le client conserve la révision observée, sans récupérer puis republier silencieusement une révision nouvelle après conflit. La première mutation d’une version publiée invalide son acceptation et commence une révision de travail. Même si l’édition native échoue ensuite, cette invalidation reste persistée : vérifier/sauvegarder la version de travail avant republication. Les requêtes concurrentes financières sont refusées409 `proposition_busy`.

Aucune conversion ni suppression d’Order n’est exposée dans cette façade. La conversion passe exclusivement par l’acceptation commerciale de la révision publiée ; `is_draft_order` reste vrai pendant la négociation. Les protections de provenance Core s’appliquent aussi aux metadata de la façade. Les messages publics et notes privées gardent leurs routes et droits séparés.


## Corps des actions historiques de négociation

Les identifiants ont1à120caractères ; revision est un entier>=1. Les objets d’actions sont stricts : les champs supplémentaires sont refusés, sauf les paramètres GET historiques non stricts explicitement décrits. Ne jamais envoyer de stage, engaged_at, author_id ou Company calculée dans le corps.

| Action | Corps |
| --- | --- |
| Admin création historique | region_id, sales_channel_id, customer_id et items requis. items : maximum200objets stricts `{variant_id,quantity,unit_price?}`, quantity entier1..100000, unit_price fini>=0. Facultatifs : email valide, shipping_phone1..100, shipping_address_id, billing_address_id, promo_codes(max50codes de1..100caractères), shipping_option_id(nullable), custom_shipping_amount fini>=0. Crée toujours un draft natif privé avant le dossier. Préférer le wizard Core pour les nouveaux parcours. |
| Admin édition historique | Tous les champs commerciaux précédents facultatifs, sans customer_id ; revision requise. Invalide la publication avant mutation native. Cet ancien éditeur conserve ses restrictions de variantes/profil de livraison ; la façade native est le parcours actuel. |
| Admin publish | `{revision,expires_at?}` ; expires_at ISO datetime futur ou null |
| Admin withdraw | `{revision}` |
| Store request-change | `{revision,message}` ; message trim1..4000caractères |
| Reject (routes quotes) | `{revision,message?}` ; message trim1..4000 |
| POST messages | `{revision,text}` ; text trim1..4000, auteur déduit de la session |
| POST notes Admin | `{text}` trim1..4000 ; session User requise, jamais exposé au Store |
| POST followup Admin | `{expected_version,action?,assignee_user_id?,due_at?,intent?}` ; expected_version entier>=1, identifiantUser ou null, date ISO avec offset ou null ; action/intention validées selon le statut et les droits. Ce versionnement est distinct de revision. |
| Store confirm | `{revision,payment_code?,payment_policy_version?,payment_data?}` ; code1..100, version entier>=0, payment_data objet provider. Avec Payment Options, utiliser les conditions retournées par la projection courante. Sans ce module, envoyer revision seule ; aucune session ou échéancier étendu n’est inventé. |
| POST quote-settings Admin | `{merchant_initiated:boolean,customer_initiated:boolean}` tous deux requis ; réponse `{quote_settings}` |

Messages : GEToffset>=0, limit1..100(default50), `{messages,count,offset,limit}`. Notes et journal : offset0..100000, limit1..100(default50), réponses `{notes,count,offset,limit}` ou `{entries,count,offset,limit}`. Les actions commerciales répondent `{proposition}` ; les routes quotes ajoutent leur alias quote. Les requêtes Store nécessitent la session Customer et la clé publishable configurée sur le canal de vente, sans token dans l’URL.

Erreurs nouvelles stables :400body/headerinvalide ;401authentification absente ;403opération/provenance interdite ;404dossier, Company ou draft non accessible ;409révision obsolète, édition native non sauvegardée, transfert incomplet ou opération financière en cours. Les transitions/validations historiques peuvent conserver400INVALID_DATA ; lire code/type/message renvoyés et ne jamais déduire un succès de l’absence de409. Une réponse perdue après confirmation se rejoue sur la même révision/acteur ; le même Order est retourné. Les reprises panier et email suivent leurs clés d’idempotence propres.

## Business facades and route ownership

Quotation and Sales Proposals activate their origins on the one shared engine. The engine's HTTP routes remain registered once; requesting an origin with no registered facade or custom backend capability is refused. Initiation settings cannot enable an origin with no registered capability. Removing a facade never rewrites existing statuses. Collections exposed by the shared company-scoped compatibility API can include both enabled origins; dedicated Admin collections select one origin explicitly, including when the HTTP path uses uppercase characters.

The cart collection/detail paths above are now supplied by Core, not this engine. Generic private preparation (`POST /admin/b2b/carts/:id/draft`) creates no negotiation and its contract belongs to Core. Engine cart-transfer routes remain the business quotation/legacy transfer protocol with their existing persistent IDs and recovery states.

Admin commercial reads require native Order read policies; mutation requires Order update, with Order create additionally required on compatibility collection creation/transfers. Quote settings require Store read/update. Core Company-scoped policies still apply in addition. These checks rely on the application's actual Medusa RBAC configuration; an authentication session alone is not the complete permission contract.

## Generated offer documents

See [Published offer documents](documents.md) for the optional Documents add-on, immutable snapshot projection, scoped generation/download APIs, public workflow and template setup. See [Transactional delivery](delivery.md) for native Notification transport and shared-brand French/English templates.


The [source-reconciled route inventory](api-route-inventory.md) enumerates exported methods and alias delegation. Counts are structural evidence only.


## Identité marchande dans la chaîne complète

Les routes commerciales Admin exigent un User natif par session/bearer et les policies natives appropriées. La mention api-key dans authenticate ne garantit pas son acceptation : le helper d’autorisation source Core exige actor_type=user et refuse les clés secrètes. Les façades Documents commerciales partagent cette chaîne ; elles diffèrent de la bibliothèque Documents standalone et de Purchase Rules, qui disposent de leur adaptation explicite des clés natives Basic. Les helpers globaux Core exigent un contexte RBAC non scoped ; aucune délégation Company marchande n’est fournie par User.metadata.
