# 📋 DOSSIER TECHNIQUE : APPLICATION FOYER RURAL D'ESNOMS AU VAL

> **Document de référence technique et fonctionnel**  
> Ce document rassemble l'ensemble des connaissances, architectures, configurations, règles métier et procédures de déploiement de l'application. Il permet de repartir à tout moment sur une conversation vierge sans perte de contexte.

---

## 1. Vue d'ensemble du Projet

- **Nom de l'application** : Foyer Rural d'Esnoms au Val
- **Objet** : Application web complète de gestion associative (adhérents, comptabilité générale, bilans annuels, gestion analytique des manifestations/fêtes, réservations tennis, stocks buvette/réserve, investissements, équipements partagés).
- **Version actuelle** : **`v8.40`** (datée du *11 décembre 2026*).
- **Hébergement & URL de production** : [https://foyer-rural-esnoms.web.app](https://foyer-rural-esnoms.web.app) (Firebase Hosting).
- **Nature du projet** : PWA (Progressive Web App) "Single Page Application", installable sur mobile/ordinateur, synchronisée en temps réel avec le Cloud et dotée d'un Service Worker offline.

---

## 2. Architecture & Stack Technique

- **Frontend** : 
  - `index.html` : Structure SPA, tous les conteneurs d'onglets et modales.
  - `app.js` : Moteur applicatif Vanilla JS (~8 400 lignes), gestionnaire d'état réactif (`STATE`), adaptateur de base de données, calculs et rendu DOM direct.
  - `index.css` : Styles CSS3 personnalisés (thème moderne, badges, responsive mobile/desktop).
- **Backend & Base de Données** : 
  - **100% Supabase (PostgreSQL 17)**. L'application a totalement migré hors de Firebase Firestore vers Supabase Cloud.
  - Client Supabase officiel : SDK `@supabase/supabase-js@2` via CDN.
  - **Adaptateur Pattern Firestore** : `app.js` intègre une couche de compatibilité (`db.collection(...).doc(...).get/set/update/delete/onSnapshot`) qui traduit les appels classiques en requêtes SQL Supabase temps réel sans altérer le reste du code.
- **Librairies tierces locales & CDN** :
  - `lucide.min.js` : Icônes vectorielles légères.
  - `xlsx.full.min.js` : SheetJS pour les exports et imports de fichiers Excel (`.xlsx`).
  - `html2pdf.bundle.min.js` : Moteur de génération PDF client pour les factures et bilans.

---

## 3. Configuration & Schéma Base de Données (Supabase)

- **URL Supabase** : `https://rdnxnksdgrxidmrlgotz.supabase.co`
- **Project Ref** : `rdnxnksdgrxidmrlgotz`
- **Anon Key (Publique)** :  
  `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJkbnhua3NkZ3J4aWRtcmxnb3R6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyMTk0NjEsImV4cCI6MjEwODc5NTQ2MX0.Iug7ZmxXY-ME43wZo_PhPT8KXfZ4idz92tZ4kiL5HVQ`

### Tables Relationnelles (Schéma `public`) :

1. **`transactions`** :
   - `id` (text, PK)
   - `date_transaction` (date)
   - `type_flux` (`Recette` ou `Dépense`)
   - `categorie_id` (text, FK logique vers `categories.id`)
   - `moyen_payement` (`Espèces`, `Chèque`, `Carte Bancaire`, `Virement`, `Réserve`)
   - `prix` (numeric)
   - `quantite` (integer, valeur par défaut `1`)
   - `montant` (numeric)
   - `paye` (boolean)
   - `description` (text)
   - `adherent_id` (text, nullable)
   - `manifestation_id` (text, nullable)
   - `investissement_id` (text, nullable)
   - `produit_id` (text, nullable)
   - `equipement_id` (text, nullable)
   - `num_cheque` (text, nullable)
   - `cheque_encaisse` (boolean)

2. **`manifestations`** :
   - `id` (text, PK)
   - `nom` (text)
   - `date_debut` (date, nullable)
   - `date_fin` (date, nullable)
   - `lieu` (text, nullable)

3. **`fete_rurale_stands`** :
   - `id` (text, PK)
   - `manifestation_id` (text, FK logique vers `manifestations.id`)
   - `nom` (text, ex: "Buvette", "Restauration", "Samedi", "Dimanche")
   - `fond_de_caisse` (numeric, initialisé au début de la fête)

4. **`fete_rurale_receipts`** :
   - `id` (text, PK)
   - `manifestation_id` (text)
   - `stand_id` (text, FK vers `fete_rurale_stands.id`)
   - `date` (date)
   - `montant` (numeric, relève de caisse du stand)
   - `comment` (text)
   - `transaction_id` (text, nullable)

5. **`fete_rurale_expenses`** :
   - `id` (text, PK)
   - `manifestation_id` (text)
   - `description` (text)
   - `date` (date)
   - `montant` (numeric)
   - `paye` (boolean)
   - `moyen_payement` (text)
   - `paye_a` (text)
   - `categorie` (text)
   - `commentaire` (text)
   - `scan` (text / base64)
   - `transaction_id` (text, nullable)

6. **`fete_rurale_partners`** :
   - `id` (text, PK)
   - `manifestation_id` (text)
   - `entreprise` (text)
   - `contact` (text)
   - `suivi_par` (text)
   - `montant_sponsoring` (numeric)
   - `moyen_payement` (text)
   - `paye` (boolean)
   - `logo` (text, nullable)
   - `transaction_id` (text, nullable)

7. **Autres Tables de Gestion** :
   - `adherents` : Adhésions, coordonnées, date cotisation, statut à jour.
   - `categories` : Nomenclature comptable analytique (`Recette`, `Dépense`, `Manifestation`).
   - `produits` : Boissons et réserve, prix vente, stock réel, seuils d'alerte.
   - `investissements` : Biens amortissables, matériel durable, date achat, état.
   - `reservations` : Réservations du court de tennis par créneau d'1h.
   - `salle_reservations` : Réservations de la Salle des Fêtes (`date_debut`, `date_fin`, `titre`, `locataire`, `telephone`, `email`, `type_reservation`, `statut`, `couleur`, `heure_debut`, `heure_fin`, `tarif`, `caution`, `commentaire`). Script SQL dans `supabase_salle_reservations.sql`.
   - `shared_equipments` : Matériel partagé (barnums, friteuses...), grille tarifaire, caution.
   - `partner_associations` : Associations partenaires empruntant du matériel.
   - `notes` : Notes et comptes-rendus de réunions.
   - `profiles` : Profils d'utilisateurs et rôles applicatifs.
   - `settings` : Configuration de l'application (émetteur, RIB, coordonnées).
   - `evolution_notes` : Boîte à idées et demandes d'évolutions.

---

## 4. Règles Métier & Logique Financière Fondamentales

### A. Règle d'Or : Isolation Manifestation vs Comptabilité Générale
- **Principe** : Une manifestation (ex: Fête Patronale) possède sa propre comptabilité autonome (fonds de caisse, relèves, achats directs, sponsors).
- **Règle absolue pour `transactions`** :
  - Les relèves de stands (`fete_rurale_receipts`), les sponsors (`fete_rurale_partners`) et les dépenses en Espèces, Chèque, CB ou Virement **NE CRÉENT AUCUNE LIGNE** dans la table générale `transactions`.
  - **SEULE exception** : lorsque le moyen de paiement d'une dépense de fête est **« Réserve »** (ex: bouteilles de champagne ou boissons prélevées sur le stock associatif).
  - Dans ce cas unique : **une seule ligne en négatif** est inscrite dans `transactions` (`montant = -Math.abs(montant)`, ex: `-58.00 €`, `description = [Déduction Réserve] champagne`, badge visuel `📦 Réserve (Déduit)`).
  - Cela permet de déduire le stock/créditer la réserve sans jamais créer de doublon.

### B. Unification des Calculs (`getManifestationFinances`)
Pour garantir que le tableau récapitulatif supérieur (**« Liste des Événements »**) et le bilan analytique inférieur (**« Bilan détaillé »**) affichent toujours des montants 100% identiques :
- **Recettes Manifestation** = Somme des relèves de stands + Sponsoring payé + Éventuelles recettes directes liées.
- **Dépenses Manifestation** = Fonds de caisse de tous les stands + Dépenses directes de l'événement + Éventuelles dépenses directes liées (hors déduction réserve négative).
- **Bilan Net** = `Recettes - Dépenses`.
- La fonction `getManifestationFinances(manifId)` dans `app.js` est la source unique de vérité partagée par :
  1. `renderManifestationsList()` (tableau de bord des événements).
  2. `renderBilanAnnuel()` (synthèse financière globale de l'exercice).

### C. Règles de Saisie des Formulaires (depuis v8.7)
- **Seul le montant/prix est obligatoire** (`required`).
- Tous les autres champs (date, description, catégorie, moyen de paiement, bénéficiaire) sont facultatifs et dotés de valeurs de repli automatiques (ex: date du jour, description `"Dépense"` ou `"Recette"`).
- Le champ **Quantité** est automatiquement initialisé à **`1`** par défaut. Le calcul total utilise `1` si le champ est vide.

### D. Périodes & Exercices Associatifs
- Les exercices comptables courent du **1er octobre au 30 septembre** (ex : `2025 / 2026`, `2026 / 2027`).
- La fonction `isDateInPeriod(dateStr, periodStr)` filtre systématiquement les écritures selon la période active sélectionnée.

### E. Exportation Exhaustive Excel (.xlsx) (depuis v8.13)
- L'export Excel (`exportFullDatabaseToExcel()`) génère un classeur structuré multi-onglets contenant 100% des données réelles de l'association sur **18 onglets complets** :
  1. `Dépenses` : Toutes les dépenses comptables de l'histoire du Foyer (tous exercices, sans filtre de période).
  2. `Recettes` : Toutes les recettes comptables de l'histoire du Foyer (tous exercices).
  3. `Manif - Dépenses` : Dépenses analytiques détaillées de toutes les manifestations.
  4. `Manif - Recettes` : Relèves et recettes de caisse de tous les stands des événements.
  5. `Manif - Stands` : Tous les stands et leurs fonds de caisse initiaux.
  6. `Manif - Sponsors` : Tous les partenaires et sponsors financiers des événements.
  7. `Manifestations` : Liste des événements avec dates, budgets, totaux réalisés et bilans nets unifiés.
  8. `Adhérents` : Membres, coordonnées complètes, sections et statut des cotisations.
  9. `Investissements` : Matériel durable, dates d'acquisition, amortissements annuels et valeurs résiduelles.
  10. `Stock & Buvette` : Produits, unités, contenances, quantités en stock, alertes et valorisation financière.
  11. `Réservations Tennis` : Planning complet des réservations des courts.
  12. `Équipements Partagés` : Liste du matériel partagé et associations partenaires associées.
  13. `Assoc Partenaires` : Coordonnées, contacts et SIRET des associations partenaires.
  14. `Notes & Réunions` : Comptes-rendus de réunions et pense-bêtes.
  15. `Catégories Compta` : Nomenclature comptable et rubriques analytiques.
  16. `Utilisateurs & Droits` : Profils d'utilisateurs et permissions d'accès.
  17. `Boîte à Idées` : Demandes d'évolutions et statuts.
  18. `Paramètres` : Coordonnées complètes de l'association (émetteur factures, SIRET, IBAN/BIC, cotisation standard, configuration logo et système).
- Ajustement automatique des largeurs de colonnes (`autoFitExcelColumns`) sur tous les onglets pour une lisibilité optimale dans Microsoft Excel, Google Sheets et LibreOffice Calc. Boutons d'export direct accessibles depuis les Paramètres, la Comptabilité, le Bilan Annuel et les Manifestations.

### F. Informations Détaillées de Moyen de Paiement (depuis v8.14)
- Ajout d'un champ optionnel `moyen_payement_info` / `num_recu` permettant de saisir les détails et références de paiement (référence virement, établissement bancaire émetteur, reçu ou numéro de terminal CB, observations d'encaissement...) :
  - **Comptabilité Générale** : disponible lors de la saisie/édition de toute dépense ou recette, avec affichage sous forme de badge discret dans la liste des écritures.
  - **Manifestations** : disponible pour les dépenses d'événement, les relèves de caisse des stands (avec sélection explicite du mode de paiement : Espèces, Carte Bancaire, Chèque, Virement) et les fiches partenaires/sponsors.
  - **Synchronisation & Rétrocompatibilité Cloud** : encodage transparent préservant 100% de la structure de base PostgreSQL/Supabase.
  - **Exportation & Importation Excel (.xlsx)** : colonne dédiée "Détails / Infos Paiement" intégrée dans les onglets Dépenses, Recettes, Manif - Dépenses, Manif - Recettes et Manif - Sponsors.

### G. Rapprochement Bancaire Automatique & Détection des Anomalies (Relevé CSV) (depuis v8.15, v8.16 & v8.17)
- Module intégré dans l'onglet **Paramètres** permettant d'importer une extraction bancaire au format CSV (Crédit Agricole, Banque Populaire, ou toute banque française) sans aucune configuration complexe :
  - **Lecture & Décodage Universels** : gestion automatique des encodages UTF-8 et Windows-1252 (ANSI), détection automatique des séparateurs (`;`, `,`, `\t`), parsing des libellés multilignes entre guillemets et repérage dynamique des colonnes de Date, Libellé, Débit, Crédit ou Montant.
  - **Moteur de Rapprochement Intelligent** : algorithme de scoring comparant le type de flux, le montant exact, la proximité temporelle et les numéros de chèques extraits des libellés bancaires.
  - **Tableau de Bord & Indicateurs KPI** : affiche instantanément le nombre d'opérations du relevé, les montants totaux débités et crédités, le nombre d'opérations rapprochées en conformité, les chèques à pointer, les opérations non saisies en compta et les écritures comptables en attente de débit bancaire.
  - **Validation « C'est bon » de la Compta en Attente (v8.16 & v8.17)** : possibilité de cliquer sur le bouton *« C'est bon »* (ou directement sur le badge de statut de la ligne) pour valider qu'une écriture comptable est bonne et conforme, la faisant basculer immédiatement dans les opérations rapprochées, avec un bouton global *« Tout Valider comme Bon »*.
  - **Prise en Compte Totale des Manifestations (v8.17)** : intégration automatique de toutes les dépenses de manifestations et des règlements de sponsors/partenaires dans le rapprochement bancaire, avec détection des chèques de manifestations, affichage dans les onglets de pointage et de compta en attente (avec badge `🎪 Nom Manifestation`), validation en 1 clic et synchronisation bidirectionnelle dans la base de données.
  - **Indicateur Visuel Vert dans les Listes Comptables & Manifestations (v8.16 & v8.17)** : affichage d'une petite coche verte *« ✓ Rapproché »* sur chaque transaction rapprochée dans les tableaux de dépenses générales, recettes générales et dépenses de manifestations, avec possibilité de basculer l'état au clic ou via le formulaire d'édition.
  - **Actions Rapides en 1 Clic** :
    - *Ajout direct en comptabilité* : pré-remplit instantanément le formulaire de transaction avec la date, le montant, le type, le libellé, le mode de paiement et la catégorie déduite.
    - *Pointage immédiat* : pointe les chèques et règlements en 1 clic unitaire ou via le bouton « Tout Pointer en 1 Clic ».
    - *Rapport d'Anomalies (.txt)* : exporte un compte-rendu clair et structuré téléchargeable pour les vérifications de trésorerie ou le commissariat aux comptes.

### H. Synchronisation Automatique avec Supabase Authentication & Verrouillage Total Hors-Session (depuis v8.18 & v8.20)
- Intégration complète et bidirectionnelle avec le service d'authentification GoTrue de Supabase :
  - **Connexion Obligatoire & Verrouillage Hors-Session (v8.20)** : L'application n'est plus accessible en mode invité ou libre. Au chargement et à la déconnexion, l'ensemble des modules (tableau de bord, comptabilité, adhérents, etc.) est totalement masqué (`display: none`), et seul l'écran d'authentification (`#login-screen`) est affiché. Aucune donnée n'est synchronisée ni visualisable sans session active validée.
  - **Création Automatique dans `auth.users`** : Tout nouveau profil enregistré dans *Paramètres -> Profils Utilisateurs & Permissions* est automatiquement provisionné dans Supabase Authentication (`POST /auth/v1/signup`) avec auto-confirmation immédiate de l'email, apparaissant instantanément dans le dashboard Supabase.
  - **Mise à Jour Sécurisée des Mots de Passe** : Lorsqu'un mot de passe est modifié dans l'application, les identifiants sont mis à jour dans Supabase Auth via token temporaire (`PUT /auth/v1/user`), sans impacter ni déconnecter la session administrateur active dans le navigateur.
  - **Révocation Instantanée des Accès** : Lors de la suppression d'un profil, son mot de passe dans Supabase Auth est automatiquement brouillé avec une chaîne aléatoire cryptographique de 64 caractères (`REVOKED_...`), et sa fiche est supprimée de la table `profiles`, interdisant toute reconnexion future.
  - **Bouton de Synchronisation Rétroactive en 1 Clic** : Bouton *« Synchroniser vers Supabase Auth »* dans l'interface permettant de provisionner en masse et de contrôler la conformité de l'ensemble des profils existants.
  - **Déconnexion Sécurisée Instantanée** : Déconnexion en 1 clic fermant la session Supabase, arrêtant les écoutes en temps réel et renvoyant l'utilisateur sur l'écran de connexion sans aucune fuite de données.

### I. Optimisation Responsive Mobile, Verrouillage Anti-Dérive & Suppression GPU (v8.21 à v8.25)
- **Optimisation des Textures & Éradication du Moiré / Scintillement Mobile (v8.25)** :
  - **Diagnostic et Résolution du Scintillement du Logo (Effet Moiré / Aliasing GPU)** : Le fichier source `logo.png` était un fichier PNG haute définition de 920×1024 px (246 Ko). Affiché dans le tiroir mobile (`#sidebar-logo` à 32×32 px) et dans l'en-tête mobile (`#mobile-header-logo` à 28×28 px), le GPU mobile devait opérer une réduction d'échelle en temps réel d'un facteur 30× à chaque milliseconde de glissement du tiroir (`translate3d`). Les tracés fins et hachures du logo tombaient entre les pixels de grille, provoquant un moiré et scintillement visuel violent.
  - **Création d'Assets Miniatures Optimisés** : Génération de `logo-sm.png` (96×96 px, 8 Ko) et `logo-192.png` (192×192 px, 23 Ko) avec ré-échantillonnage Lanczos pré-filtré. Les logos sont désormais en correspondance quasi 1:1 avec les pixels physiques des écrans Retina/OLED mobiles, éliminant tout artefact d'échantillonnage et réduisant la consommation de mémoire vidéo de 97%.
  - **Suppression Définitive de l'Allocation de Filigrane sur Mobile** : Modification de `renderLogo()` dans `app.js` pour forcer `watermark.style.backgroundImage = 'none'` et `display: none` dès que `window.innerWidth <= 768px`. Le compositeur GPU mobile n'alloue plus de calque bitmap plein écran en tâche de fond.
  - **Fluidité Parfaite de l'Ouverture du Menu sans Gel d'Image** : Remplacement de l'alternance `display: none / block` sur `#sidebar-backdrop` par une gestion d'état pure `visibility: hidden / visible` avec transition d'opacité, supprimant le reflow synchrone (gel de 1 frame) au clic sur l'icône burger.
  - **Correction du Décalage d'Ancrage (`scroll-margin-top`)** : Ajout de `scroll-margin-top: calc(70px + env(safe-area-inset-top))` sur `.glass-panel` et `#manifestation-details-panel`, garantissant que le défilement automatique lors de l'ouverture des détails d'un événement ne se glisse plus sous l'en-tête fixe mobile.
- **Éradication Définitive des Scintillements et Blocs Blancs (v8.24)** :
  - **Tiroir mobile Hardware-Accelerated 3D sans scintillement** : La barre latérale mobile passe en `transform: translate3d(-100%, 0, 0)` avec `will-change: transform`, `backface-visibility: hidden` et `-webkit-font-smoothing: antialiased`. Ce réglage verrouille le lissage de la police lors du glissement, empêchant le scintillement (alternance subpixel RGB / niveaux de gris). Ajout d'une croix de fermeture tactile dédiée (`btn-sidebar-close-mobile`).
  - **Suppression du saut de 4px du voile noir** : Élimination de `animation: fadeIn` sur `#sidebar-backdrop` (qui appliquait un `translateY(4px)` parasite faisant sauter tout l'écran au clic sur le burger) au profit d'une transition d'opacité pure (`transition: opacity 0.2s ease`).
  - **Suppression du blanc au changement d'onglet** : Suppression de l'animation `fadeIn` sur `.tab-pane` qui démarrait à `opacity: 0` pendant 300ms, créant un trou blanc visible (« blocs blancs ») suivi d'un saut de 4px vers le haut. Les onglets s'affichent désormais instantanément de manière stable.
  - **Stratégie Service Worker Network-First et Rechargement Automatique** : Le Service Worker interroge en priorité le réseau pour les documents HTML et recharge automatiquement l'application dès qu'une nouvelle version est activée (`navigator.serviceWorker.oncontrollerchange`), évitant que le smartphone ne reste bloqué indéfiniment sur un ancien cache défectueux. Ajout d'un bouton de purge manuelle d'urgence dans les paramètres.
- **Verrouillage Matériel du Viewport et Élimination Définitive des Dérives et Blocs Blancs (v8.23)** :
  - **Suppression du filigrane sur mobile** : `#main-bg-watermark` passe en `display: none !important` sous 768px. Ce filigrane fixe en plein écran saturait la mémoire de tuilage du compositeur GPU sous Chromium/WebKit mobile lors des longs défilements, provoquant l'abandon de rastérisation et l'apparition de rectangles blancs (« blancs ») et saccades violentes (« ça saute »).
  - **Suppression de `isolation: isolate`** sur toutes les cartes, libérant les couches GPU et permettant un rendu vectoriel direct sans surcharge mémoire.
  - **Verrouillage de l'échelle du viewport** : `<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">`, interdisant tout zoom ou pan horizontal intempestif sur mobile.
  - **Neutralisation de l'élargissement de grille CSS (min-width: 0)** : Élimination de tous les styles inline `grid-template-columns` rigides (ex: 3 colonnes) sur `.dashboard-sections`, `.dashboard-metrics` et `.stands-grid`. Application stricte de `min-width: 0 !important; max-width: 100% !important;` sur tous les enfants de grilles et conteneurs pour empêcher un tableau intérieur d'élargir le canvas à 1600px.
  - **Défilement tactile confiné pour les tableaux** : `touch-action: pan-x pan-y !important; overscroll-behavior-x: contain !important;` sur `.table-responsive`, garantissant que les swipes horizontaux restent strictement cantonnés au tableau sans jamais faire glisser l'écran ni l'en-tête.
  - **Centrage fluide des détails de manifestation** : Lors du clic sur « Voir bilan analytique », scroll automatique doux vers le panneau de détails (`panel.scrollIntoView({ behavior: 'smooth' })`).
- **Résolution des Échecs de Rastérisation GPU et des Blocs Blancs (v8.22)** :
  - Sur mobile, `body` conservait une hauteur contrainte `100vh` avec `overflow: hidden`, entrant en conflit avec le défilement de `.main-content`. Dans Chromium Android, ce conflit empêchait l'allocation normale des tuiles de rastérisation GPU dès que le défilement dépassait 100vh, laissant d'immenses blocs blancs non peints et des saccades violentes.
  - Rétablissement complet du modèle de défilement natif de la page : `html: height: 100%; overflow-y: auto`, `body: height: auto; min-height: 100%; display: block; overflow-y: auto`, assurant une rastérisation fluide et continue sans aucun trou blanc.
  - Confinement strict de la largeur du document (`width: 100%; max-width: 100vw; overflow: hidden` sur les cartes et conteneurs) interdisant tout débordement latéral du viewport lors des défilements de tableaux.
  - Prise en compte de la Dynamic Island et des encoches via `env(safe-area-inset-top)` sur le header fixe, le tiroir latéral et le contenu principal.
  - Réorganisation ergonomique des boutons d'actions en grille 2 colonnes (`grid-template-columns: 1fr 1fr`) parfaitement proportionnée pour les écrans étroits.
  - Réinitialisation automatique du défilement haut de page (`window.scrollTo(0, 0)` et `scrollTop = 0`) lors des changements d'onglets pour garantir un affichage propre dès le premier pixel.
- **Élimination des Scintillements et Sauts d'Images** :
  - Suppression de la directive superflue `transform: translateZ(0)` sur l'ensemble des cartes et conteneurs (`.glass-panel, .stat-card, .card, etc.`), qui provoquait sur mobile une prolifération de couches de composition GPU concurrentes (z-fighting) et des saccades/scintillements au défilement.
  - Refonte du filigrane de fond (`#main-bg-watermark`) : passage en ancrage statique complet `position: fixed; inset: 0; width: 100%; height: 100%; transform: none !important;` au lieu des recalculs dynamiques `top: 50%/45%` et `translate(-50%, -50%) translateZ(0)` qui oscillaient à chaque escamotage de la barre d'adresse mobile.
  - Attributs dimensionnels explicites (`width`, `height`, `loading="eager"`, `decoding="async"`) sur tous les logos et miniatures (`#sidebar-logo`, `#mobile-header-logo`, `#login-logo-img`, `.table-thumbnail`, `.partner-logo-img`) afin d'éradiquer tout saut de mise en page (CLS - Cumulative Layout Shift).
  - Neutralisation des animations de redessin continu Chart.js lors des recalculs de viewport mobile (`animation: false`, `resizeDelay: 100`).

### J. Optimisation GPU Mobile, Éradication des Blocs Blancs & Fluidification des Rendus (v8.26)
- **Suppression Intégrale de `backdrop-filter` & Flous GPU** :
  - Élimination de `backdrop-filter: blur(4px)` sur `.modal-overlay`, `.modal-content`, `.mobile-header`, `.sidebar`, `#sidebar-backdrop`, `.glass-panel` et les cartes, au profit de fonds solides ou semi-opaques classiques nets (`rgba(15, 23, 42, 0.55)`). Révocation explicite (`backdrop-filter: none !important; -webkit-backdrop-filter: none !important;`) prévenant la désactivation subite de tuiles GPU sous Chromium Android.
- **Confinement & Optimisation du Filigrane de Fond (`#main-bg-watermark`)** :
  - Ancrage statique dédié `position: fixed; inset: 0; pointer-events: none; z-index: -10;` sans aucun `background-attachment: fixed` (qui déclenchait des recalculs de texture à chaque frame de défilement). Neutralisation complète sur mobile (`display: none !important; background-image: none !important;`) dans le CSS et dans `renderLogo()`.
- **Isolation du Header Fixe & Stabilisation des Conteneurs de Défilement** :
  - Attribution stricte de `transform: translateZ(0) !important` et `will-change: transform !important` sur `.mobile-header` uniquement (barre supérieure fixe), stabilisant son calque de composition sans prolifération de couches GPU.
  - Découplage complet des conteneurs de tableaux horizontaux (`.table-responsive`, `.table-container`, `.card-table-wrapper`) avec `-webkit-overflow-scrolling: touch`, `overscroll-behavior-x: contain` et isolation de rendu `contain: paint`. Aucune imbrication conflictuelle de `sticky`, `transform` et `backdrop-filter`.
  - Application de `contain: layout` sur les sections majeures (`.tab-pane`, `.accounting-sub-pane`).
- **Remplacement des Transitions Généralisées (`transition: all`) par des Transitions Ciblées** :
  - Remplacement de la variable globale `--transition: all 0.2s ease-in-out` par des micro-transitions ciblées (`color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease`), ainsi que sur les zones de dépôt de fichiers Excel et relevés CSV, éliminant les reflows et recalculs de styles intempestifs.
- **Sécurisation des Souscriptions Supabase Realtime & Optimisation des Rendus DOM** :
  - Éradication des doubles et triples abonnements concurrents au démarrage (`onAuthStateChange` et `getSession()` exécutés simultanément) grâce à un verrou d'état (`isSupabaseSyncActive` / `currentSyncUserId`), et neutralisation du réabonnement destructif lors des rafraîchissements de token (`event === 'TOKEN_REFRESHED'`).
  - Fluidification de la navigation par onglets (`setupNavigation`) : suppression des destructions et reconstructions DOM systématiques des tableaux lors d'un simple changement d'onglet si les données sont déjà montées.
  - Remplacement de l'assignation itérative lente `listBody.innerHTML +=` dans les boucles forEach au profit d'accumulations de chaînes de caractères avec injection atomique unique, supprimant les freezes et décharges de mémoire du ramasse-miettes (GC).

### K. Indicateurs Clés & Total en Euros de la Réserve Boissons (v8.27)
- **Bandeau de Synthèse Réserve (`tab-reserve`)** :
  - Intégration en haut de l'onglet **Boissons & Réserve** d'un bloc métrique réactif (`.dashboard-metrics`) comprenant 4 cartes KPI :
    1. **Valeur Totale Réserve** (`#reserve-total-valeur`) : somme en euros calculée dynamiquement sur l'ensemble des articles (`quantite_stock * prix`).
    2. **Quantité Totale en Stock** (`#reserve-total-quantite`) : total des unités et bouteilles actuellement disponibles.
    3. **Références Boissons** (`#reserve-total-produits`) : nombre total d'articles/boissons référencés.
    4. **Alertes Stock Bas** (`#reserve-stock-alerts`) : nombre de produits dont le stock actuel est inférieur ou égal au seuil d'alerte défini.
- **Synchronisation en Temps Réel** :
  - Mise à jour instantanée de ces 4 compteurs lors des saisies de nouveaux produits, modifications de prix/stock, suppressions, ajustements lors de l'inventaire de fin d'année et réception d'événements Supabase Realtime.
  - Prise en charge native dans `setupNavigation` pour garantir un affichage fluide dès l'ouverture de l'onglet.

### L. Planning Annuel & Réservations de la Salle des Fêtes (v8.28)
- **Onglet dédié `tab-salle` (Salle des Fêtes)** :
  - **Calendrier Annuel sur 12 colonnes mensuelles** (Janvier à Décembre × 31 jours) mettant en évidence les week-ends, la date du jour et les jours non valides.
  - **Codes Couleur Verrouillés par Type (`v8.29`)** : La couleur de chaque réservation est strictement déterminée par son `type_reservation` (`Particulier`, `Association / Foyer`, `Commune / Mairie`, `Mariage / Fête`, `Réunion`, `Autre`) sans modification manuelle possible.
  - **Synchronisation Comptable Automatique (`v8.30`)** : Toute réservation non annulée ayant un `tarif > 0` crée et maintient automatiquement une recette liée (`transaction_id` / `tx-salle-<id>`) dans `public.transactions` sous la catégorie `Location Salle` avec l'ensemble des détails (dates, horaires, type, locataire, téléphone, email, caution, remarques, moyen/statut de paiement et chèque). En cas de mise à `0`, d'annulation ou de suppression, la transaction liée est nettoyée automatiquement.
  - **En-têtes Figés 2D & Paramétrage Types/Couleurs (`v8.31` / `v8.33`)** : La ligne des mois (`Janvier`–`Décembre`) et la colonne des jours (`1`–`31`) sont figées (`position: sticky`) lors du défilement vertical et horizontal, notamment sur mobile. La légende statique a été retirée, les filtres (`Rechercher...`, `Type`, `Masquer annulées`) ont été déplacés en bas du calendrier pour dégager l'écran mobile, et les noms/couleurs des types de réservation sont directement modifiables dans l'onglet `Paramètres` (synchronisés via `settings/app.foyer_salle_types`).
  - **Plages Multi-Jours & Statuts** : Support des réservations sur un ou plusieurs jours (`date_debut` → `date_fin`), horaires optionnels, statut (`Confirmée`, `Option / En attente`, `Annulée`), coordonnées locataire, tarif, caution et remarques.
  - **Persistance Supabase Double Mode** :
    - Mode principal : table PostgreSQL dédiée `public.salle_reservations` (`supabase_salle_reservations.sql`) avec RLS `authenticated` et abonnement Supabase Realtime.
    - Mode compatibilité automatique : si `public.salle_reservations` n'existe pas encore dans Supabase (`PGRST205`), bascule transparente sur le document `settings` (`id = 'salle_reservations'`) avec migration automatique dès la création de la table SQL.
  - **Export Excel & Droits d'Accès** : Onglet `"Salle des Fêtes"` ajouté à l'export `.xlsx` et gestion des permissions par profil (`lecture/ecriture`, `lecture seule`, `masqué`).

### M. Activation / Masquage des Onglets du Menu Latéral (v8.34)
- **Personnalisation du menu de gauche dans `Paramètres`** :
  - Section dédiée **« Affichage des Onglets du Menu »** (`#settings-menu-visibility-panel`) permettant à l'administrateur d'activer ou masquer individuellement chacun des 10 onglets fonctionnels (`dashboard`, `adherents`, `tennis`, `salle`, `comptabilite`, `bilan`, `manifestations`, `reserve`, `investissements`, `notes`), tandis que `Paramètres / Supabase` reste verrouillé actif pour éviter tout blocage.
  - **Persistance & Sync Cloud** : Stocké dans `localStorage` (`foyer_hidden_tabs`) et synchronisé en temps réel sur Supabase dans `settings/app` (`foyer_hidden_tabs`), avec application immédiate sur la barre latérale, les profils utilisateurs restreints, les cartes KPI liées et alertes du Tableau de bord.

### N. Tarifs Prédéfinis pour la Salle des Fêtes (v8.35)
- **Grille Tarifaire Configurable dans `Paramètres`** :
  - Section dédiée **« Tarifs Prédéfinis (Salle des Fêtes) »** (`#settings-salle-tarifs-list`, `#form-add-salle-tarif`) permettant de consulter, créer, modifier et supprimer des formules tarifaires prédéfinies (libellé, tarif en € et caution optionnelle en €, ex. `1 journée = 50 €`, `2 jours (Week-end) = 80 €`, `Gratuit / Association / Mairie = 0 €`) ou de réinitialiser les valeurs par défaut.
- **Sélection Rapide dans le Formulaire de Réservation (`#modal-salle`)** :
  - Ajout d'un sélecteur `#salle-tarif-preset` permettant de choisir un tarif prédéfini lors de l'enregistrement ou de l'édition d'une réservation, pré-remplissant automatiquement `#salle-tarif` et `#salle-caution` et déclenchant la synchronisation comptable (`onSalleTarifOrPayChange()`).
- **Persistance & Sync Cloud** : Stocké dans `localStorage` (`foyer_salle_tarifs`) et synchronisé en temps réel sur Supabase dans `settings/app` (`foyer_salle_tarifs`).

### O. Suivi des Quotas Supabase Plan Gratuit (v8.36 / v8.37)
- **Panneau dédié dans `Paramètres`** (`#settings-supabase-quotas-panel`) :
  - Jauges visuelles **100% exactes** (sans aucune estimation locale depuis `v8.37`) avec seuils d'alerte automatiques (**70% attention**, **85% critique**) pour la **Base de données (`/ 500 Mo`)**, le **Stockage fichiers (`/ 1 Go`)** et les **Utilisateurs actifs du mois (`/ 50 000`)**, accompagnées d'un détail pliable de l'espace par table et d'un rappel des quotas mensuels automatiques (*Egress 5 Go*, *Log Ingestion 1 Go*, *Log Query 100 Go*) avec lien direct vers *Supabase Billing Usage*.
  - **Mesure exacte via RPC SQL (`supabase_quota_metrics.sql`)** : Fonction `public.get_supabase_quota_usage()` (`SECURITY DEFINER`, authentification obligatoire, + `NOTIFY pgrst, 'reload schema'`) interrogeant `pg_database_size(current_database())`, `pg_total_relation_size`, `storage.objects` et `auth.users`. Tant que la fonction SQL n'est pas installée, un bandeau guidé en 3 étapes (copie SQL, lien direct vers le SQL Editor du projet, vérification) s'affiche à la place de toute estimation.
  - **Alerte proactive sur le Tableau de bord** : Si la base ou le stockage dépasse 75%, une alerte s'affiche automatiquement dans *Alertes & Actions Requises*.

### P. Chauffage Salle des Fêtes & Suivi Mairie au Bilan (v8.39)
- **Paramètre Chauffage dans `Paramètres`** :
  - Configuration d'un tarif unitaire optionnel (€/kWh ou unité) et/ou d'un forfait chauffage par défaut (`foyer_salle_chauffage_config`, synchronisé dans `settings/app`).
- **Saisie lors de la Réservation (`#modal-salle`)** :
  - Champ dédié `Chauffage (€)` (`#salle-chauffage`) avec calculateur optionnel depuis les index relevés (`#salle-chauffage-index-debut` / `#salle-chauffage-index-fin`) et récapitulatif en direct `Total = Location + Chauffage`.
  - La recette liée en Comptabilité (`tx-salle-<id>`) sous la catégorie `Location Salle` enregistre le montant total payé par le locataire (`Location + Chauffage`) tout en détaillant les deux parts dans son libellé et en stockant `chauffage` dans `public.salle_reservations` (avec repli automatique vers `settings/app.foyer_salle_chauffage_by_id` si la colonne SQL n'est pas encore ajoutée).
- **Planning & Bilan Annuel (`#tab-salle` & `#tab-bilan`)** :
  - Le KPI `Recettes Salle` (`#salle-kpi-revenue`) et la catégorie `Location Salle` du Bilan annuel affichent le montant total encaissé (`Location + Chauffage`), et le KPI `#salle-kpi-chauffage` (`Chauffage Relevé`) affiche la part chauffage cumulée.
  - Ajout de la catégorie de dépense standard `Chauffage Salle des Fêtes` (`id: "cat-chauffage-salle"`, créée automatiquement dans `DEFAULT_CATEGORIES` et injectée une fois sur les bases existantes). Les chèques de reversement versés à la Mairie sont enregistrés normalement en dépense sous cette catégorie et comptent dans le total des dépenses et le `Bilan Net`.
  - Le Bilan inclut un panneau récapitulatif **Suivi Chauffage Salle des Fêtes (Reversement Mairie)** affichant le total encaissé, le total chauffage relevé, la part location hors chauffage, les dépenses déjà enregistrées sous `Chauffage Salle des Fêtes`, le reste à reverser à la Mairie et un bouton en 1 clic pour pré-remplir le chèque de dépense.

### Q. Export Excel Ciblé par Onglet & Raccourci Salle sur Tableau de Bord (v8.40)
- **Export par onglet (`exportCurrentTabToExcel()`)** :
  - Les boutons `Export Excel (.xlsx)` placés dans les onglets (`#tab-salle`, `#tab-comptabilite`, `#tab-bilan`, `#tab-manifestations`) exportent désormais **uniquement les données de l'onglet actif** (`Salle_des_Fetes_<année>.xlsx`, `Comptabilite_<exercice>.xlsx`, `Bilan_Financier_<exercice>.xlsx` via `computeBilanAnnuelData()`, ou `Manifestations_<exercice>.xlsx` / détail de la manifestation ouverte).
  - **Seul le bouton `Exporter Données Actuelles (.xlsx)` de `#tab-settings` (`Paramètres`)** appelle `exportFullDatabaseToExcel()` pour générer le classeur complet à 18 onglets.
- **Tableau de bord (`#tab-dashboard`)** :
  - Suppression du bouton `Export Excel (.xlsx)` et remplacement par un bouton d'action rapide **Réserver la Salle** appelant `openSalleModalForDate()`.

---

## 5. Règle Impérative de Versioning & Déploiement

À **chaque modification ou correction de code**, appliquer rigoureusement la procédure suivante :

1. **Incrémenter le numéro de version** (ex : passer de `v8.9` à `v8.10` ou `v9.0`) dans les 4 fichiers :
   - `sw.js` :
     ```javascript
     const CACHE_NAME = 'foyer-rural-cache-vX.X';
     // et les query params '?v=X.X' dans ASSETS
     ```
   - `manifest.json` :
     ```json
     "start_url": "/index.html?v=X.X",
     // et les query params des icônes '?v=X.X'
     ```
   - `index.html` :
     - Mettre à jour tous les tags `<link>` et `<script>` (`?v=X.X`).
     - Mettre à jour le badge visuel et le texte sous **Paramètres & Configuration Supabase** -> **Version & Dernières Modifications** :
       - Nouveau numéro de version (ex: `v8.10`).
       - Date courante en français (ex: `23 novembre 2026`).
       - Résumé concis et clair de la modification.
   - `app.js` :
     ```javascript
     const APP_VERSION = "X.X";
     ```

2. **Validation de syntaxe (zéro tolérance d'erreur)** :
   ```bash
   node -c app.js && node -c sw.js
   ```

3. **Commit Git** :
   ```bash
   git add app.js index.html manifest.json sw.js DOSSIER_TECHNIQUE.md
   git commit -m "vX.X: Description claire de la modification"
   ```

4. **Déploiement en production** :
   ```bash
   npx firebase-tools deploy --only hosting
   ```
   *L'URL de production [https://foyer-rural-esnoms.web.app](https://foyer-rural-esnoms.web.app) est mise à jour immédiatement.*

---

## 6. Structure des Fichiers Clés du Dépôt

```
/home/gythomas/Antigravity/Foyer Rural/
├── index.html            # Interface utilisateur complète (SPA, modales, formulaires)
├── app.js                # Logique applicative, moteur financier, adaptateur Supabase
├── index.css             # Feuille de styles CSS3 responsive
├── sw.js                 # Service Worker (Cache PWA & offline)
├── manifest.json         # Manifeste PWA
├── firebase.json         # Configuration Firebase Hosting
├── DOSSIER_TECHNIQUE.md  # Ce dossier technique de référence
└── .agents/
    └── AGENTS.md         # Règles de projet obligatoires (versioning & badge)
```
