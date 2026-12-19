// ============================================================================
// Safe Lucide icon rendering helper
const APP_VERSION = "8.43";

function safeCreateIcons() {
    if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
        try {
            lucide.createIcons();
        } catch (e) {
            console.warn("Lucide createIcons warning:", e);
        }
    }
}

// --- Bank Reconciliation Status Helper ---
function isTransactionRapproche(t) {
    if (!t) return false;
    if (t.rapproche || t.statut === "Rapproché" || t.statut === "rapproche") return true;

    // Check linked general transaction if t is a manifestation expense or partner
    if (t.transaction_id && typeof STATE !== 'undefined' && STATE.transactions) {
        const linkedTx = STATE.transactions.find(tx => tx.id === t.transaction_id);
        if (linkedTx && (linkedTx.rapproche || linkedTx.statut === "Rapproché" || linkedTx.statut === "rapproche")) return true;
    }
    if (t.reserve_transaction_id && typeof STATE !== 'undefined' && STATE.transactions) {
        const linkedTx = STATE.transactions.find(tx => tx.id === t.reserve_transaction_id);
        if (linkedTx && (linkedTx.rapproche || linkedTx.statut === "Rapproché" || linkedTx.statut === "rapproche")) return true;
    }

    // Check linked manifestation expense if t is a general transaction
    if (t.manifestation_id && typeof STATE !== 'undefined' && STATE.feteRuraleExpenses) {
        const linkedExp = STATE.feteRuraleExpenses.find(e => e.transaction_id === t.id || e.reserve_transaction_id === t.id);
        if (linkedExp && (linkedExp.rapproche || linkedExp.statut === "Rapproché" || linkedExp.statut === "rapproche")) return true;
    }

    if (typeof BANK_RECON_STATE !== 'undefined' && BANK_RECON_STATE && BANK_RECON_STATE.active && BANK_RECON_STATE.matched) {
        return BANK_RECON_STATE.matched.some(m => m.tx && (
            m.tx.id === t.id ||
            (t.transaction_id && m.tx.id === t.transaction_id) ||
            (t.reserve_transaction_id && m.tx.id === t.reserve_transaction_id)
        ) && m.status === "OK");
    }
    return false;
}

// --- Payment Info Packing & Normalization Helpers ---
function packCommentWithPaymentInfo(comment, info) {
    const c = (comment || "").trim();
    const inf = (info || "").trim();
    if (!inf) return c;
    return `[Paiement: ${inf}] ${c}`.trim();
}

function unpackCommentAndPaymentInfo(rawText) {
    const raw = (rawText || "").trim();
    const m = raw.match(/^\[Paiement:\s*([^\]]+)\]\s*(.*)$/s);
    if (m) {
        return {
            moyen_payement_info: m[1].trim(),
            comment: m[2].trim()
        };
    }
    return {
        moyen_payement_info: "",
        comment: raw
    };
}

function packReceiptComment(comment, moyen, info) {
    const c = (comment || "").trim();
    const m = (moyen || "Espèces").trim();
    const inf = (info || "").trim();
    const header = inf ? `${m} | ${inf}` : m;
    return `[Paiement: ${header}] ${c}`.trim();
}

function unpackReceiptComment(rawText) {
    const raw = (rawText || "").trim();
    const match = raw.match(/^\[Paiement:\s*([^\]]+)\]\s*(.*)$/s);
    if (match) {
        const header = match[1].trim();
        const comment = match[2].trim();
        if (header.includes("|")) {
            const parts = header.split("|");
            return {
                moyen_payement: parts[0].trim() || "Espèces",
                moyen_payement_info: parts.slice(1).join("|").trim(),
                comment: comment
            };
        } else {
            return {
                moyen_payement: header || "Espèces",
                moyen_payement_info: "",
                comment: comment
            };
        }
    }
    return {
        moyen_payement: "Espèces",
        moyen_payement_info: "",
        comment: raw
    };
}

function normalizeLoadedItems(col, items) {
    if (!Array.isArray(items)) return items;
    if (col === 'transactions') {
        items.forEach(t => {
            if (!t.moyen_payement_info && t.num_recu) {
                t.moyen_payement_info = t.num_recu;
            }
        });
    } else if (col === 'feteRuraleExpenses') {
        items.forEach(e => {
            if (!e.manifestation_id) e.manifestation_id = "man-fete-rurale";
            if (e.commentaire) {
                const up = unpackCommentAndPaymentInfo(e.commentaire);
                if (up.moyen_payement_info && !e.moyen_payement_info) {
                    e.moyen_payement_info = up.moyen_payement_info;
                    e.commentaire = up.comment;
                }
            }
        });
    } else if (col === 'feteRuraleReceipts') {
        items.forEach(r => {
            if (!r.manifestation_id) r.manifestation_id = "man-fete-rurale";
            if (r.comment) {
                const up = unpackReceiptComment(r.comment);
                if (up.moyen_payement && !r.moyen_payement) {
                    r.moyen_payement = up.moyen_payement;
                }
                if (up.moyen_payement_info && !r.moyen_payement_info) {
                    r.moyen_payement_info = up.moyen_payement_info;
                }
                r.comment = up.comment;
            }
        });
    } else if (col === 'feteRuralePartners') {
        items.forEach(p => {
            if (!p.manifestation_id) p.manifestation_id = "man-fete-rurale";
            if (p.suivi_par) {
                const up = unpackCommentAndPaymentInfo(p.suivi_par);
                if (up.moyen_payement_info && !p.moyen_payement_info) {
                    p.moyen_payement_info = up.moyen_payement_info;
                    p.suivi_par = up.comment;
                }
            }
        });
    } else if (col === 'feteRuraleStands') {
        items.forEach(s => {
            if (!s.manifestation_id) s.manifestation_id = "man-fete-rurale";
        });
    }
    return items;
}

// --- Central State Store ---
let STATE = {
    adherents: [],
    transactions: [],
    categories: [],
    manifestations: [],
    investissements: [],
    produits: [],
    reservations: [],
    salleReservations: [],
    factures: [],
    notes: [],
    supabaseConfig: null,
    supabaseEnabled: true,
    firebaseConfig: null,
    firebaseEnabled: false,
    feteRuraleStands: [],
    feteRuraleReceipts: [],
    feteRuraleExpenses: [],
    feteRuralePartners: [],
    currentPeriod: "",
    profiles: [],
    evolutionNotes: [],
    sharedEquipments: [],
    partnerAssociations: [],
    currentUserProfile: null,
    masterAdminEmail: null,
    profilesLoaded: false,
    masterAdminEmailLoaded: false,
    hiddenTabs: null
};

// Mode indicators
let dbMode = 'local'; // 'local', 'supabase', or 'firebase'
let db = null; // Active database adapter reference
let activeCloudListeners = [];
let currentWeekStartDate = new Date(); // Active tennis calendar week
let financeChartInstance = null;
let categoryChartInstance = null;
let manifestationChartInstance = null;
let selectedNoteId = null;
let activeManifestationId = null;

function isCloudDb() {
    return dbMode === 'supabase' || dbMode === 'firebase';
}

function getCurrentUser() {
    if (window.supabaseSession && window.supabaseSession.user) {
        return window.supabaseSession.user;
    }
    if (window.firebase && typeof firebase.auth === 'function' && firebase.auth().currentUser) {
        return firebase.auth().currentUser;
    }
    return null;
}

let SORTS = {
    transactions: { field: 'date_transaction', direction: 'desc' },
    depenses: { field: 'date_transaction', direction: 'desc' },
    recettes: { field: 'date_transaction', direction: 'desc' },
    manifestations: { field: 'date_debut', direction: 'asc' },
    produits: { field: 'nom_boisson', direction: 'asc' },
    investissements: { field: 'date_acquisition', direction: 'desc' },
    manifestationExpenses: { field: 'date', direction: 'desc' },
    adherents: { field: 'nom', direction: 'asc' }
};

function toggleSort(section, field) {
    const current = SORTS[section];
    if (current.field === field) {
        current.direction = current.direction === 'asc' ? 'desc' : 'asc';
    } else {
        current.field = field;
        current.direction = 'asc';
    }
    
    updateSortIndicators(section);
    
    if (section === 'transactions') renderTransactionsList();
    if (section === 'depenses') renderGeneralExpensesList();
    if (section === 'recettes') renderGeneralReceiptsList();
    if (section === 'manifestations') renderManifestationsList();
    if (section === 'produits') renderProduitsList();
    if (section === 'investissements') renderInvestissementsList();
    if (section === 'manifestationExpenses') renderFeteRurale();
    if (section === 'adherents') renderAdherentsList();
}

function updateSortIndicators(section) {
    document.querySelectorAll(`[data-sort-${section}]`).forEach(el => {
        const baseText = el.getAttribute('data-text');
        const field = el.getAttribute(`data-sort-${section}`);
        const current = SORTS[section];
        
        if (current.field === field) {
            el.innerText = baseText + (current.direction === 'asc' ? ' ▲' : ' ▼');
            el.style.color = 'var(--primary)';
        } else {
            el.innerText = baseText;
            el.style.color = '';
        }
    });
}


// --- Default Categories for Seeding ---
const DEFAULT_CATEGORIES = [
    // Recettes
    { id: "cat-1", libelle: "Cotisations & Adhésions", type: "Recette" },
    { id: "cat-2", libelle: "Subventions communales", type: "Recette" },
    { id: "cat-3", libelle: "Dons & Sponsoring", type: "Recette" },
    { id: "cat-4", libelle: "Recettes Diverses", type: "Recette" },
    
    // Dépenses
    { id: "cat-5", libelle: "Entretien des Infrastructures", type: "Dépense" },
    { id: "cat-6", libelle: "Matériel & Fournitures", type: "Dépense" },
    { id: "cat-7", libelle: "Frais de Fonctionnement", type: "Dépense" },
    { id: "cat-8", libelle: "Investissement Amortissable", type: "Dépense" },
    { id: "cat-9", libelle: "Ajustement Inventaire", type: "Dépense" },
    { id: "cat-10", libelle: "Dépenses Diverses", type: "Dépense" },
    { id: "cat-chauffage-salle", libelle: "Chauffage Salle des Fêtes", type: "Dépense" },
    
    // Manifestations
    { id: "cat-11", libelle: "Animation", type: "Manifestation" },
    { id: "cat-12", libelle: "Buffet", type: "Manifestation" },
    { id: "cat-13", libelle: "Buvette", type: "Manifestation" },
    { id: "cat-14", libelle: "Chars / Défilé", type: "Manifestation" },
    { id: "cat-15", libelle: "Décoration", type: "Manifestation" },
    { id: "cat-16", libelle: "Autre", type: "Manifestation" }
];

// --- 1. INITIALIZATION & DATA SEEDING ---
document.addEventListener("DOMContentLoaded", () => {
    initApp();
});

function initApp() {
    initPeriod();

    // Sync header version badges with APP_VERSION
    const mobileVerEl = document.getElementById("mobile-header-version");
    if (mobileVerEl) mobileVerEl.textContent = "v" + APP_VERSION;
    const sidebarVerEl = document.getElementById("sidebar-version-badge");
    if (sidebarVerEl) sidebarVerEl.textContent = "v" + APP_VERSION;
    
    // 1. Supabase Configuration (Primary Cloud Backend)
    const savedSbConfig = localStorage.getItem("foyer_supabase_config");
    const savedSbEnabled = localStorage.getItem("foyer_supabase_enabled");
    
    STATE.supabaseConfig = savedSbConfig ? JSON.parse(savedSbConfig) : DEFAULT_SUPABASE_CONFIG;
    STATE.supabaseEnabled = savedSbEnabled !== null ? (savedSbEnabled === "true") : true;

    // Populate Supabase form in Settings tab
    const sbUrlInput = document.getElementById("sb-url");
    const sbAnonInput = document.getElementById("sb-anonKey");
    const sbRefInput = document.getElementById("sb-projectRef");
    const sbEnabledInput = document.getElementById("sb-enabled");
    if (sbUrlInput) sbUrlInput.value = STATE.supabaseConfig.url || "";
    if (sbAnonInput) sbAnonInput.value = STATE.supabaseConfig.anonKey || "";
    if (sbRefInput) sbRefInput.value = STATE.supabaseConfig.projectRef || "";
    if (sbEnabledInput) sbEnabledInput.checked = STATE.supabaseEnabled;

    // Fallback Firebase check
    const savedFbConfig = localStorage.getItem("foyer_firebase_config");
    const savedFbEnabled = localStorage.getItem("foyer_firebase_enabled");
    if (savedFbConfig) STATE.firebaseConfig = JSON.parse(savedFbConfig);
    if (savedFbEnabled === "true") STATE.firebaseEnabled = true;

    // 2. Initialize database connection
    if (STATE.supabaseEnabled && typeof window.supabase !== 'undefined') {
        connectSupabase();
    } else if (STATE.firebaseEnabled && STATE.firebaseConfig && STATE.firebaseConfig.apiKey) {
        connectFirebase();
    } else {
        connectLocal();
    }

    // 3. Setup UI tabs and subtabs
    setupNavigation();
    setupSubNavigation();
    initLogo();
    initSalleTypes();
    initSalleTarifs();
    initSalleChauffageSetting();
    initMenuTabsVisibility();
    
    // Apply saved sidebar collapse preference on desktop
    if (window.innerWidth > 768) {
        const savedCollapsed = localStorage.getItem("foyer_sidebar_collapsed");
        if (savedCollapsed === "true") {
            const appContainer = document.querySelector(".app-container");
            if (appContainer) appContainer.classList.add("sidebar-collapsed");
        }
    }
    
    // 4. Setup tennis week navigation
    setWeekStart(new Date());
    
    // Initialize icons
    safeCreateIcons();
}

// --- Local Storage Database Mode ---
function connectLocal() {
    dbMode = 'local';
    updateDbStatusBadge();
    
    const localData = localStorage.getItem("foyer_rural_db");
    if (localData) {
        STATE = { ...STATE, ...JSON.parse(localData) };
        console.log("Loaded state from LocalStorage", STATE);
        
        // Auto-patch category types for legacy databases
        let patched = false;
        if (!STATE.categories || STATE.categories.length === 0) {
            STATE.categories = [...DEFAULT_CATEGORIES];
            patched = true;
        } else {
            STATE.categories.forEach(c => {
                if (!c.type) {
                    const def2 = DEFAULT_CATEGORIES.find(dc => dc.libelle.toLowerCase() === c.libelle.toLowerCase()) || 
                                 DEFAULT_CATEGORIES.find(dc => dc.id === c.id);
                    c.type = def2 ? def2.type : "Recette";
                    patched = true;
                }
            });
            if (ensureDefaultChauffageSalleCategoryIfNeeded(STATE.categories, false)) {
                patched = true;
            }
        }
        
        // Ensure new arrays exist and patch missing manifestation_id
        if (!STATE.salleReservations) { STATE.salleReservations = []; patched = true; }
        if (!STATE.factures) { STATE.factures = []; patched = true; }
        if (!STATE.feteRuraleStands) { STATE.feteRuraleStands = []; patched = true; }
        else {
            STATE.feteRuraleStands.forEach(s => {
                if (!s.manifestation_id) {
                    s.manifestation_id = "man-fete-rurale";
                    patched = true;
                }
            });
        }
        if (!STATE.feteRuraleReceipts) { STATE.feteRuraleReceipts = []; patched = true; }
        else {
            STATE.feteRuraleReceipts.forEach(r => {
                if (!r.manifestation_id) {
                    r.manifestation_id = "man-fete-rurale";
                    patched = true;
                }
            });
        }
        if (!STATE.feteRuraleExpenses) { STATE.feteRuraleExpenses = []; patched = true; }
        else {
            STATE.feteRuraleExpenses.forEach(e => {
                if (!e.manifestation_id) {
                    e.manifestation_id = "man-fete-rurale";
                    patched = true;
                }
            });
        }
        if (!STATE.feteRuralePartners) { STATE.feteRuralePartners = []; patched = true; }
        else {
            STATE.feteRuralePartners.forEach(p => {
                if (!p.manifestation_id) {
                    p.manifestation_id = "man-fete-rurale";
                    patched = true;
                }
            });
        }

        // Ensure "man-fete-rurale" exists
        if (!STATE.manifestations.some(m => m.id === "man-fete-rurale")) {
            STATE.manifestations.push({
                id: "man-fete-rurale",
                nom: "Fête Rurale",
                date_debut: "2026-08-15",
                date_fin: "2026-08-16",
                lieu: "Place du Village",
                special: true
            });
            patched = true;
        }

        ['transactions', 'feteRuraleExpenses', 'feteRuraleReceipts', 'feteRuralePartners', 'feteRuraleStands'].forEach(col => {
            if (STATE[col]) normalizeLoadedItems(col, STATE[col]);
        });
        
        if (patched) {
            saveState();
        }
        
        refreshAllViews();
    } else {
        // Seed with demo data
        console.log("No data found. Seeding database with demo data...");
        seedDemoData();
    }
}

// --- Supabase Cloud Database Configuration ---
const DEFAULT_SUPABASE_CONFIG = {
    url: "https://rdnxnksdgrxidmrlgotz.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJkbnhua3NkZ3J4aWRtcmxnb3R6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyMTk0NjEsImV4cCI6MjEwODc5NTQ2MX0.Iug7ZmxXY-ME43wZo_PhPT8KXfZ4idz92tZ4kiL5HVQ",
    projectRef: "rdnxnksdgrxidmrlgotz"
};

const COLLECTION_TABLE_MAP = {
    'feteRuraleStands': 'fete_rurale_stands',
    'feteRuraleReceipts': 'fete_rurale_receipts',
    'feteRuraleExpenses': 'fete_rurale_expenses',
    'feteRuralePartners': 'fete_rurale_partners',
    'evolutionNotes': 'evolution_notes',
    'sharedEquipments': 'shared_equipments',
    'partnerAssociations': 'partner_associations',
    'salleReservations': 'salle_reservations'
};

function getTableName(col) {
    return COLLECTION_TABLE_MAP[col] || col;
}

const TABLE_COLUMNS = {
    adherents: ['id', 'numero_adherent', 'nom', 'prenom', 'email', 'date_adhesion', 'cotisation_a_jour', 'gestanet_periods', 'created_at', 'telephone', 'adresse', 'section', 'sexe', 'date_naissance', 'cotisation_reglee'],
    categories: ['id', 'libelle', 'type', 'created_at'],
    manifestations: ['id', 'nom', 'date_debut', 'date_fin', 'lieu', 'budget_prevu', 'statut', 'description', 'created_at', 'special'],
    investissements: ['id', 'libelle', 'date_acquisition', 'montant_achat', 'duree_amortissement_ans', 'etat', 'moyen_payement', 'num_cheque', 'cheque_encaisse', 'remarques', 'valeur_residuelle', 'created_at'],
    produits: ['id', 'nom_boisson', 'prix', 'quantite_stock', 'seuil_alerte', 'unite', 'contenance', 'categorie_stock', 'created_at'],
    reservations: ['id', 'date', 'hour', 'adherent_id', 'court', 'created_at'],
    salle_reservations: ['id', 'date_debut', 'date_fin', 'titre', 'locataire', 'telephone', 'email', 'type_reservation', 'statut', 'couleur', 'heure_debut', 'heure_fin', 'tarif', 'chauffage', 'caution', 'commentaire', 'transaction_id', 'moyen_payement', 'paye', 'num_cheque', 'cheque_encaisse', 'moyen_payement_info', 'created_at'],
    notes: ['id', 'titre', 'date_reunion', 'contenu', 'manifestation_id', 'created_at'],
    transactions: ['id', 'type_flux', 'date_transaction', 'categorie_id', 'description', 'montant', 'quantite', 'prix', 'moyen_payement', 'paye', 'num_cheque', 'cheque_encaisse', 'date_encaissement', 'adherent_id', 'manifestation_id', 'investissement_id', 'produit_id', 'equipement_id', 'shared_equipment_id', 'num_recu', 'facture_client_nom', 'facture_numero', 'reallocated', 'created_at', 'exercice', 'categorie_nom', 'manifestation_nom', 'statut', 'prix_unitaire'],
    fete_rurale_stands: ['id', 'nom', 'fond_de_caisse', 'manifestation_id', 'created_at'],
    fete_rurale_receipts: ['id', 'stand_id', 'manifestation_id', 'date', 'montant', 'comment', 'transaction_id', 'created_at'],
    fete_rurale_expenses: ['id', 'manifestation_id', 'description', 'date', 'montant', 'paye', 'moyen_payement', 'paye_a', 'categorie', 'commentaire', 'scan', 'transaction_id', 'created_at'],
    fete_rurale_partners: ['id', 'manifestation_id', 'entreprise', 'contact', 'suivi_par', 'paye', 'moyen_payement', 'montant_sponsoring', 'logo', 'transaction_id', 'created_at'],
    profiles: ['id', 'name', 'email', 'password', 'permissions', 'role', 'created_at'],
    evolution_notes: ['id', 'text', 'type', 'status', 'created_at'],
    shared_equipments: ['id', 'nom', 'description', 'partners', 'created_at'],
    partner_associations: ['id', 'nom', 'contact', 'email', 'phone', 'adresse', 'siret', 'created_at'],
    settings: ['id', 'data', 'created_at', 'updated_at']
};

const DATE_COLUMNS = new Set(['date_adhesion', 'date_debut', 'date_fin', 'date_acquisition', 'date', 'date_reunion', 'date_transaction', 'date_encaissement']);
const NUMERIC_COLUMNS = new Set(['montant', 'quantite', 'prix', 'budget_prevu', 'montant_achat', 'duree_amortissement_ans', 'valeur_residuelle', 'quantite_stock', 'seuil_alerte', 'fond_de_caisse', 'montant_sponsoring', 'prix_unitaire', 'tarif', 'chauffage', 'caution']);
const BOOLEAN_COLUMNS = new Set(['cotisation_a_jour', 'cotisation_reglee', 'paye', 'cheque_encaisse', 'reallocated', 'special']);
const JSON_COLUMNS = new Set(['permissions', 'partners', 'data', 'gestanet_periods']);

function toIsoDate(val) {
    if (!val) return null;
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    if (isNaN(d.getTime())) return null;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function sanitizeForPostgres(table, data) {
    if (!data || typeof data !== 'object') return data;
    if (table === 'settings') return data;
    
    const validCols = TABLE_COLUMNS[table];
    const out = {};
    for (const key of Object.keys(data)) {
        if (validCols && !validCols.includes(key)) continue;
        const val = data[key];
        
        if (DATE_COLUMNS.has(key)) {
            out[key] = (val === '' || val === undefined || val === null) ? null : toIsoDate(val);
        } else if (NUMERIC_COLUMNS.has(key)) {
            out[key] = (val === '' || val === undefined || val === null) ? (key === 'quantite' ? 1 : 0) : (Number(val) || 0);
        } else if (BOOLEAN_COLUMNS.has(key)) {
            out[key] = Boolean(val);
        } else if (JSON_COLUMNS.has(key)) {
            if (key === 'gestanet_periods') {
                out[key] = Array.isArray(val) ? val : [];
            } else {
                out[key] = val && typeof val === 'object' ? val : {};
            }
        } else if (typeof val === 'string') {
            if (val === '' && (key.endsWith('_id') || key === 'court' || key === 'scan' || key === 'logo')) {
                out[key] = null;
            } else {
                out[key] = val;
            }
        } else if (val === undefined) {
            out[key] = null;
        } else {
            out[key] = val;
        }
    }
    return out;
}

// Upload file to Supabase Public Storage bucket 'foyer-rural'
async function uploadFileToStorage(file, folder = 'uploads') {
    if (window.supabaseClient) {
        const fileExt = file.name ? file.name.split('.').pop() : 'bin';
        const cleanExt = (fileExt || 'bin').replace(/[^a-zA-Z0-9]/g, '');
        const filePath = `${folder}/${Date.now()}_${Math.random().toString(36).substr(2, 6)}.${cleanExt}`;
        const { data, error } = await window.supabaseClient.storage
            .from('foyer-rural')
            .upload(filePath, file, { cacheControl: '3600', upsert: true });
        if (error) {
            console.error("Storage upload error:", error);
            throw error;
        }
        const { data: pubData } = window.supabaseClient.storage
            .from('foyer-rural')
            .getPublicUrl(filePath);
        return pubData.publicUrl;
    }
    throw new Error("Supabase Storage non disponible.");
}

function createSupabaseDbAdapter(supabaseClient) {
    function collection(col) {
        const tbl = getTableName(col);
        return {
            doc(id) {
                return {
                    id,
                    ref: { id, col },
                    async set(data, options = {}) {
                        let payload = { id, ...data };
                        if (col === 'settings') {
                            if (options && options.merge) {
                                const { data: existing } = await supabaseClient.from('settings').select('data').eq('id', id).maybeSingle();
                                const merged = { ...(existing?.data || {}), ...data };
                                payload = { id, data: merged, updated_at: new Date().toISOString() };
                            } else {
                                payload = { id, data, updated_at: new Date().toISOString() };
                            }
                        } else {
                            payload = sanitizeForPostgres(tbl, payload);
                        }
                        const { error } = await supabaseClient.from(tbl).upsert(payload);
                        if (error) {
                            console.error(`Supabase set error on ${col}/${id}:`, error);
                            throw error;
                        }
                    },
                    async update(data) {
                        if (col === 'settings') {
                            const { data: existing } = await supabaseClient.from('settings').select('data').eq('id', id).maybeSingle();
                            const merged = { ...(existing?.data || {}), ...data };
                            const { error } = await supabaseClient.from('settings').upsert({ id, data: merged, updated_at: new Date().toISOString() });
                            if (error) throw error;
                            return;
                        }
                        const payload = sanitizeForPostgres(tbl, data);
                        const { error } = await supabaseClient.from(tbl).update(payload).eq('id', id);
                        if (error) {
                            console.error(`Supabase update error on ${col}/${id}:`, error);
                            throw error;
                        }
                    },
                    async delete() {
                        const { error } = await supabaseClient.from(tbl).delete().eq('id', id);
                        if (error) {
                            console.error(`Supabase delete error on ${col}/${id}:`, error);
                            throw error;
                        }
                    },
                    async get() {
                        const { data, error } = await supabaseClient.from(tbl).select('*').eq('id', id).maybeSingle();
                        if (error) throw error;
                        return {
                            exists: !!data,
                            data: () => data ? (col === 'settings' ? (data.data || {}) : data) : null
                        };
                    },
                    onSnapshot(callback, errorCallback) {
                        supabaseClient.from(tbl).select('*').eq('id', id).maybeSingle()
                            .then(({ data, error }) => {
                                if (error) {
                                    if (errorCallback) errorCallback(error);
                                    return;
                                }
                                callback({
                                    exists: !!data,
                                    data: () => data ? (col === 'settings' ? (data.data || {}) : data) : null
                                });
                            })
                            .catch(err => {
                                if (errorCallback) errorCallback(err);
                            });

                        const chName = `ch_doc_${col}_${id}_${Date.now()}`;
                        const ch = supabaseClient.channel(chName)
                            .on('postgres_changes', { event: '*', schema: 'public', table: tbl, filter: `id=eq.${id}` }, async () => {
                                const { data } = await supabaseClient.from(tbl).select('*').eq('id', id).maybeSingle();
                                callback({
                                    exists: !!data,
                                    data: () => data ? (col === 'settings' ? (data.data || {}) : data) : null
                                });
                            })
                            .subscribe();

                        return () => {
                            supabaseClient.removeChannel(ch);
                        };
                    }
                };
            },
            async add(data) {
                const id = data.id || ('doc_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6));
                let payload = { id, ...data };
                if (col === 'settings') {
                    payload = { id, data, updated_at: new Date().toISOString() };
                } else {
                    payload = sanitizeForPostgres(tbl, payload);
                }
                const { data: inserted, error } = await supabaseClient.from(tbl).insert(payload).select().single();
                if (error) {
                    console.error(`Supabase add error on ${col}:`, error);
                    throw error;
                }
                return { id: inserted ? inserted.id : id };
            },
            async get() {
                const { data, error } = await supabaseClient.from(tbl).select('*');
                if (error) {
                    console.error(`Supabase get error on ${col}:`, error);
                    throw error;
                }
                const rows = data || [];
                return {
                    docs: rows.map(r => ({
                        id: r.id,
                        ref: { id: r.id, col },
                        data: () => col === 'settings' ? (r.data || {}) : r
                    })),
                    empty: rows.length === 0,
                    size: rows.length,
                    forEach(cb) {
                        rows.forEach(r => {
                            cb({
                                id: r.id,
                                ref: { id: r.id, col },
                                data: () => col === 'settings' ? (r.data || {}) : r
                            });
                        });
                    }
                };
            },
            onSnapshot(callback, errorCallback) {
                supabaseClient.from(tbl).select('*')
                    .then(({ data, error }) => {
                        if (error) {
                            if (errorCallback) errorCallback(error);
                            return;
                        }
                        const rows = data || [];
                        callback({
                            docs: rows.map(r => ({
                                id: r.id,
                                data: () => col === 'settings' ? (r.data || {}) : r
                            })),
                            empty: rows.length === 0,
                            size: rows.length,
                            forEach(cb) {
                                rows.forEach(r => {
                                    cb({
                                        id: r.id,
                                        data: () => col === 'settings' ? (r.data || {}) : r
                                    });
                                });
                            }
                        });
                    })
                    .catch(err => {
                        if (errorCallback) errorCallback(err);
                    });

                const chName = `ch_col_${col}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
                const ch = supabaseClient.channel(chName)
                    .on('postgres_changes', { event: '*', schema: 'public', table: tbl }, async () => {
                        const { data } = await supabaseClient.from(tbl).select('*');
                        if (data) {
                            callback({
                                docs: data.map(r => ({
                                    id: r.id,
                                    data: () => col === 'settings' ? (r.data || {}) : r
                                })),
                                empty: data.length === 0,
                                size: data.length,
                                forEach(cb) {
                                    data.forEach(r => {
                                        cb({
                                            id: r.id,
                                            data: () => col === 'settings' ? (r.data || {}) : r
                                        });
                                    });
                                }
                            });
                        }
                    })
                    .subscribe();

                return () => {
                    supabaseClient.removeChannel(ch);
                };
            }
        };
    }

    return {
        collection,
        batch() {
            const operations = [];
            return {
                set(docRef, data) {
                    operations.push({ type: 'set', col: docRef.col, id: docRef.id, data });
                },
                update(docRef, data) {
                    operations.push({ type: 'update', col: docRef.col, id: docRef.id, data });
                },
                delete(docRef) {
                    operations.push({ type: 'delete', col: docRef.col, id: docRef.id });
                },
                async commit() {
                    const deletesByTable = {};
                    for (const op of operations) {
                        const tbl = getTableName(op.col);
                        if (op.type === 'delete') {
                            if (!deletesByTable[tbl]) deletesByTable[tbl] = [];
                            deletesByTable[tbl].push(op.id);
                        } else if (op.type === 'set') {
                            const payload = sanitizeForPostgres(tbl, { id: op.id, ...op.data });
                            await supabaseClient.from(tbl).upsert(payload);
                        } else if (op.type === 'update') {
                            const payload = sanitizeForPostgres(tbl, op.data);
                            await supabaseClient.from(tbl).update(payload).eq('id', op.id);
                        }
                    }
                    for (const [tbl, ids] of Object.entries(deletesByTable)) {
                        for (let i = 0; i < ids.length; i += 100) {
                            const chunk = ids.slice(i, i + 100);
                            await supabaseClient.from(tbl).delete().in('id', chunk);
                        }
                    }
                }
            };
        }
    };
}

let currentSyncUserId = null;
let isSupabaseSyncActive = false;

// Start continuous Supabase sync across collections
function startSupabaseSync() {
    // Ensure user is authenticated before syncing or displaying app
    const curUser = getCurrentUser();
    if (!curUser) {
        const loginScreen = document.getElementById("login-screen");
        if (loginScreen) loginScreen.style.display = "flex";
        const appContainer = document.querySelector(".app-container");
        if (appContainer) appContainer.style.display = "none";
        return;
    }

    // Prevent duplicate sync loops when already active for the current user
    if (isSupabaseSyncActive && currentSyncUserId === curUser.id) {
        return;
    }

    activeCloudListeners.forEach(unsub => {
        if (typeof unsub === 'function') unsub();
    });
    activeCloudListeners = [];

    currentSyncUserId = curUser.id;
    isSupabaseSyncActive = true;

    // Ensure main app container is displayed and login screen hidden
    const loginScreen = document.getElementById("login-screen");
    if (loginScreen) loginScreen.style.display = "none";
    const appContainer = document.querySelector(".app-container");
    if (appContainer) appContainer.style.display = "flex";

    // 1. Listen to settings collection to synchronize configurations
    const settingsUnsub = db.collection("settings").doc("app").onSnapshot(doc => {
        if (doc && doc.exists) {
            const data = doc.data();
            if (data.master_admin_email !== undefined) {
                STATE.masterAdminEmail = data.master_admin_email;
            }
            STATE.masterAdminEmailLoaded = true;

            if (data.foyer_logo_url !== undefined) {
                localStorage.setItem("foyer_logo_url", data.foyer_logo_url);
            }
            if (data.foyer_logo_opacity !== undefined) {
                localStorage.setItem("foyer_logo_opacity", data.foyer_logo_opacity);
            }
            if (data.foyer_cotisation_amount !== undefined) {
                localStorage.setItem("foyer_cotisation_amount", data.foyer_cotisation_amount);
            }
            if (Array.isArray(data.foyer_salle_types) && data.foyer_salle_types.length > 0) {
                const normalizedTypes = normalizeSalleTypesList(data.foyer_salle_types);
                STATE.salleTypes = normalizedTypes;
                localStorage.setItem("foyer_salle_types", JSON.stringify(normalizedTypes));
                populateSalleTypeDropdowns();
            }
            if (Array.isArray(data.foyer_salle_tarifs)) {
                const normalizedTarifs = normalizeSalleTarifsList(data.foyer_salle_tarifs);
                STATE.salleTarifs = normalizedTarifs;
                localStorage.setItem("foyer_salle_tarifs", JSON.stringify(normalizedTarifs));
                populateSalleTarifPresetsDropdown();
            }
            if (data.foyer_salle_chauffage_config && typeof data.foyer_salle_chauffage_config === "object") {
                const normalizedChaufCfg = normalizeSalleChauffageConfig(data.foyer_salle_chauffage_config);
                STATE.salleChauffageConfig = normalizedChaufCfg;
                localStorage.setItem("foyer_salle_chauffage_config", JSON.stringify(normalizedChaufCfg));
                renderSettingsSalleChauffage();
            }
            if (data.foyer_salle_chauffage_by_id && typeof data.foyer_salle_chauffage_by_id === "object") {
                STATE.salleChauffageById = { ...data.foyer_salle_chauffage_by_id };
                localStorage.setItem("foyer_salle_chauffage_by_id", JSON.stringify(STATE.salleChauffageById));
                if (Array.isArray(STATE.salleReservations)) {
                    STATE.salleReservations = applySalleChauffageFallback(STATE.salleReservations);
                }
            }
            if (Array.isArray(data.foyer_hidden_tabs)) {
                const normalizedHidden = normalizeHiddenTabsList(data.foyer_hidden_tabs);
                STATE.hiddenTabs = normalizedHidden;
                localStorage.setItem("foyer_hidden_tabs", JSON.stringify(normalizedHidden));
            }

            const logoUrl = localStorage.getItem("foyer_logo_url") || "logo.png?v=8.43";
            const opacity = localStorage.getItem("foyer_logo_opacity") !== null ? 
                Number(localStorage.getItem("foyer_logo_opacity")) : 0.05;
            renderLogo(logoUrl, opacity);
            updateLogoControls(logoUrl, opacity);

            const cotInput = document.getElementById("settings-cotisation-amount");
            if (cotInput) {
                cotInput.value = getCotisationAmount();
            }
            debouncedRefreshAllViews();
        }
    }, err => {
        console.warn("Settings fetch warning:", err);
    });
    activeCloudListeners.push(settingsUnsub);

    // 2. Listen to all data collections in real time
    const collections = [
        'adherents', 'transactions', 'categories', 'manifestations', 
        'investissements', 'produits', 'reservations', 'notes',
        'feteRuraleStands', 'feteRuraleReceipts', 'feteRuraleExpenses', 'feteRuralePartners',
        'profiles', 'evolutionNotes', 'sharedEquipments', 'partnerAssociations'
    ];

    collections.forEach(col => {
        const unsub = db.collection(col).onSnapshot(snapshot => {
            let items = [];
            snapshot.forEach(doc => {
                items.push({ id: doc.id, ...doc.data() });
            });
            items = normalizeLoadedItems(col, items);
            if (col === 'categories') {
                if (items.length === 0) {
                    DEFAULT_CATEGORIES.forEach(dc => {
                        db.collection("categories").doc(dc.id).set(dc).catch(() => {});
                    });
                } else {
                    ensureDefaultChauffageSalleCategoryIfNeeded(items, true);
                }
            }
            STATE[col] = items;
            if (col === 'profiles') {
                STATE.profilesLoaded = true;
            }
            debouncedRefreshAllViews();
        }, error => {
            console.error(`Supabase listen error on ${col}:`, error);
        });
        activeCloudListeners.push(unsub);
    });

    // 3. Synchronisation dédiée Salle des Fêtes (table salle_reservations + fallback settings)
    startSalleReservationsSync();

    // 3b. Synchronisation temps réel des Factures & Coordonnées Émetteur (via settings)
    startFacturesSync();
    const emitterUnsub = db.collection("settings").doc("emitter").onSnapshot(doc => {
        if (doc && doc.exists) {
            const data = doc.data();
            if (data && typeof data === "object" && Object.keys(data).length > 0) {
                STATE.emitterInfo = data;
                localStorage.setItem("foyer_emitter_info", JSON.stringify(data));
                initEmitterSettings();
            }
        }
    }, err => {
        console.warn("Emitter settings fetch warning:", err);
    });
    activeCloudListeners.push(emitterUnsub);

    // 4. Chargement en arrière-plan des quotas Supabase (pour Paramètres & alertes Tableau de bord)
    setTimeout(() => {
        if (typeof fetchSupabaseQuotaUsage === "function") {
            fetchSupabaseQuotaUsage(false);
        }
    }, 1500);
}

// --- Supabase Database Mode Connection ---
function connectSupabase() {
    try {
        const config = STATE.supabaseConfig || DEFAULT_SUPABASE_CONFIG;
        if (!window.supabase) {
            console.warn("Supabase library not loaded. Falling back to local mode.");
            connectLocal();
            return;
        }

        window.supabaseClient = window.supabase.createClient(config.url, config.anonKey);
        window.db = createSupabaseDbAdapter(window.supabaseClient);
        db = window.db;
        dbMode = 'supabase';
        updateDbStatusBadge();

        // Listen to Auth State Changes
        window.supabaseClient.auth.onAuthStateChange((event, session) => {
            window.supabaseSession = session;
            const user = session?.user;
            const logoutBtn = document.getElementById("btn-sidebar-logout");
            const loginScreen = document.getElementById("login-screen");
            const appContainer = document.querySelector(".app-container");

            if (user) {
                if (loginScreen) loginScreen.style.display = "none";
                if (appContainer) appContainer.style.display = "flex";
                if (logoutBtn) logoutBtn.style.display = "flex";
                if (!STATE.masterAdminEmail && user.email) {
                    STATE.masterAdminEmail = user.email.toLowerCase();
                    STATE.masterAdminEmailLoaded = true;
                }
                if (event !== 'TOKEN_REFRESHED') {
                    startSupabaseSync();
                    debouncedRefreshAllViews();
                }
            } else {
                // Strict logout / unauthenticated lock: hide all app contents
                if (loginScreen) {
                    loginScreen.style.display = "flex";
                    loginScreen.style.zIndex = "9999";
                }
                if (appContainer) appContainer.style.display = "none";
                if (logoutBtn) logoutBtn.style.display = "none";
                activeCloudListeners.forEach(unsub => {
                    if (typeof unsub === 'function') unsub();
                });
                activeCloudListeners = [];
                currentSyncUserId = null;
                isSupabaseSyncActive = false;
                STATE.currentUserProfile = null;
            }
        });

        // Trigger initial session check
        window.supabaseClient.auth.getSession().then(({ data: { session } }) => {
            const logoutBtn = document.getElementById("btn-sidebar-logout");
            const loginScreen = document.getElementById("login-screen");
            const appContainer = document.querySelector(".app-container");

            if (session && session.user) {
                window.supabaseSession = session;
                if (loginScreen) loginScreen.style.display = "none";
                if (appContainer) appContainer.style.display = "flex";
                if (logoutBtn) logoutBtn.style.display = "flex";
                startSupabaseSync();
                debouncedRefreshAllViews();
            } else {
                window.supabaseSession = null;
                if (loginScreen) {
                    loginScreen.style.display = "flex";
                    loginScreen.style.zIndex = "9999";
                }
                if (appContainer) appContainer.style.display = "none";
                if (logoutBtn) logoutBtn.style.display = "none";
            }
        });

    } catch (e) {
        console.error("Supabase init failed:", e);
        alert("Échec de la connexion à Supabase. Utilisation du mode local.");
        STATE.supabaseEnabled = false;
        connectLocal();
    }
}

// --- Firebase Cloud Storage Database Mode (Legacy Fallback) ---
let activeFirebaseListeners = [];

function connectFirebase() {
    try {
        if (typeof firebase === 'undefined' || !firebase.apps) {
            connectLocal();
            return;
        }
        if (!firebase.apps.length) {
            if (STATE.firebaseConfig) {
                firebase.initializeApp(STATE.firebaseConfig);
            } else {
                firebase.initializeApp();
            }
        }
        db = firebase.firestore();
        dbMode = 'firebase';
        updateDbStatusBadge();
        
        firebase.auth().onAuthStateChanged(user => {
            activeFirebaseListeners.forEach(unsub => unsub());
            activeFirebaseListeners = [];
            
            if (user) {
                document.getElementById("login-screen").style.display = "none";
                const logoutBtn = document.getElementById("btn-sidebar-logout");
                if (logoutBtn) logoutBtn.style.display = "flex";
                
                const appContainer = document.querySelector(".app-container");
                if (appContainer) appContainer.style.display = "flex";
                
                const settingsUnsub = db.collection("settings").doc("app").onSnapshot(doc => {
                    if (doc.exists) {
                        const data = doc.data();
                        if (data.master_admin_email !== undefined) {
                            STATE.masterAdminEmail = data.master_admin_email;
                        }
                        if (Array.isArray(data.foyer_hidden_tabs)) {
                            const normalizedHidden = normalizeHiddenTabsList(data.foyer_hidden_tabs);
                            STATE.hiddenTabs = normalizedHidden;
                            localStorage.setItem("foyer_hidden_tabs", JSON.stringify(normalizedHidden));
                        }
                        STATE.masterAdminEmailLoaded = true;
                        refreshAllViews();
                    }
                });
                activeFirebaseListeners.push(settingsUnsub);
                const facturesUnsub = db.collection("settings").doc("factures").onSnapshot(doc => {
                    const docData = doc && doc.exists ? doc.data() : null;
                    STATE.factures = Array.isArray(docData?.items) ? docData.items : [];
                    debouncedRefreshAllViews();
                });
                activeFirebaseListeners.push(facturesUnsub);
                
                const collections = [
                    'adherents', 'transactions', 'categories', 'manifestations', 
                    'investissements', 'produits', 'reservations', 'salleReservations', 'notes',
                    'feteRuraleStands', 'feteRuraleReceipts', 'feteRuraleExpenses', 'feteRuralePartners',
                    'profiles', 'evolutionNotes', 'sharedEquipments', 'partnerAssociations'
                ];
                
                collections.forEach(col => {
                    const unsub = db.collection(col).onSnapshot(snapshot => {
                        let items = [];
                        snapshot.forEach(doc => {
                            items.push({ id: doc.id, ...doc.data() });
                        });
                        items = normalizeLoadedItems(col, items);
                        STATE[col] = items;
                        debouncedRefreshAllViews();
                    });
                    activeFirebaseListeners.push(unsub);
                });
            } else {
                document.getElementById("login-screen").style.display = "flex";
                const logoutBtn = document.getElementById("btn-sidebar-logout");
                if (logoutBtn) logoutBtn.style.display = "none";
                const appContainer = document.querySelector(".app-container");
                if (appContainer) appContainer.style.display = "none";
            }
        });
        
    } catch (e) {
        console.error("Firebase init failed:", e);
        connectLocal();
    }
}

function showLoginScreen() {
    const loginScreen = document.getElementById("login-screen");
    if (loginScreen) {
        loginScreen.style.display = "flex";
        loginScreen.style.zIndex = "9999";
        const emailInput = document.getElementById("login-email");
        if (emailInput) emailInput.focus();
    }
    const appContainer = document.querySelector(".app-container");
    if (appContainer) {
        appContainer.style.display = "none";
    }
}

function hideLoginScreen() {
    if (!getCurrentUser()) {
        // Authentification impérative : impossible d'accéder à l'application sans compte connecté
        return;
    }
    const loginScreen = document.getElementById("login-screen");
    if (loginScreen) {
        loginScreen.style.display = "none";
    }
    const appContainer = document.querySelector(".app-container");
    if (appContainer) {
        appContainer.style.display = "flex";
    }
}

async function handleLoginSubmit(e) {
    e.preventDefault();
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    const errorMsg = document.getElementById("login-error-msg");
    const submitBtn = document.getElementById("btn-login-submit");
    
    if (errorMsg) errorMsg.style.display = "none";
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = "Connexion en cours...";
    }
    
    try {
        if (window.supabaseClient) {
            let { data, error } = await window.supabaseClient.auth.signInWithPassword({ email, password });
            if (error) {
                // If sign in fails, try sign up if credentials match an existing configured profile
                const existingProfile = (STATE.profiles || []).find(p => p.email && p.email.toLowerCase() === email.toLowerCase());
                if (existingProfile && existingProfile.password === password) {
                    const { data: signUpData, error: signUpErr } = await window.supabaseClient.auth.signUp({
                        email,
                        password,
                        data: { name: existingProfile.name || email }
                    });
                    if (signUpErr) {
                        throw error;
                    }
                    data = signUpData;
                } else {
                    throw error;
                }
            }
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerText = "Se connecter";
            }
            window.supabaseSession = data?.session || data;
            document.getElementById("login-form").reset();
            
            // Déverrouiller et afficher l'application
            const loginScreen = document.getElementById("login-screen");
            if (loginScreen) loginScreen.style.display = "none";
            const appContainer = document.querySelector(".app-container");
            if (appContainer) appContainer.style.display = "flex";
            const logoutBtn = document.getElementById("btn-sidebar-logout");
            if (logoutBtn) logoutBtn.style.display = "flex";

            startSupabaseSync();
            debouncedRefreshAllViews();
        } else if (window.firebase && typeof firebase.auth === 'function') {
            await firebase.auth().signInWithEmailAndPassword(email, password);
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerText = "Se connecter";
            }
            document.getElementById("login-form").reset();
            const loginScreen = document.getElementById("login-screen");
            if (loginScreen) loginScreen.style.display = "none";
            const appContainer = document.querySelector(".app-container");
            if (appContainer) appContainer.style.display = "flex";
        }
    } catch (err) {
        console.error("Sign in failed:", err);
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = "Se connecter";
        }
        if (errorMsg) {
            errorMsg.innerText = "Identifiants incorrects : " + (err.message || err);
            errorMsg.style.display = "block";
        }
    }
}

async function logoutUser() {
    if (confirm("Voulez-vous vraiment vous déconnecter ?")) {
        try {
            if (window.supabaseClient) {
                await window.supabaseClient.auth.signOut();
                window.supabaseSession = null;
                STATE.currentUserProfile = null;
                activeCloudListeners.forEach(unsub => {
                    if (typeof unsub === 'function') unsub();
                });
                activeCloudListeners = [];
                currentSyncUserId = null;
                isSupabaseSyncActive = false;

                // Masquage total et immédiat de l'application
                const appContainer = document.querySelector(".app-container");
                if (appContainer) appContainer.style.display = "none";

                // Affichage exclusif de l'écran de connexion
                const loginScreen = document.getElementById("login-screen");
                if (loginScreen) {
                    loginScreen.style.display = "flex";
                    loginScreen.style.zIndex = "9999";
                }
                const logoutBtn = document.getElementById("btn-sidebar-logout");
                if (logoutBtn) logoutBtn.style.display = "none";

                const loginForm = document.getElementById("login-form");
                if (loginForm) loginForm.reset();
                const errorMsg = document.getElementById("login-error-msg");
                if (errorMsg) errorMsg.style.display = "none";

                const emailInput = document.getElementById("login-email");
                if (emailInput) emailInput.focus();
            } else if (window.firebase && typeof firebase.auth === 'function') {
                await firebase.auth().signOut();
                const appContainer = document.querySelector(".app-container");
                if (appContainer) appContainer.style.display = "none";
                const loginScreen = document.getElementById("login-screen");
                if (loginScreen) loginScreen.style.display = "flex";
                dbMode = 'local';
                updateDbStatusBadge();
            }
        } catch (err) {
            alert("Erreur lors de la déconnexion : " + err.message);
        }
    }
}

// --- Seed Demo Data ---
function seedDemoData() {
    STATE.categories = [...DEFAULT_CATEGORIES];
    
    // Seed Adhérents
    STATE.adherents = [
        { id: "adh-1", nom: "Dupont", prenom: "Jean", email: "jean.dupont@gmail.com", date_adhesion: "2025-01-15", cotisation_a_jour: true, numero_adherent: "ADH-2025-0001", gestanet_periods: ["2024-2025", "2025-2026"] },
        { id: "adh-2", nom: "Curie", prenom: "Marie", email: "marie.curie@science.fr", date_adhesion: "2025-02-10", cotisation_a_jour: true, numero_adherent: "ADH-2025-0002", gestanet_periods: ["2025-2026"] },
        { id: "adh-3", nom: "Martin", prenom: "Pierre", email: "pierre.martin@outlook.com", date_adhesion: "2024-09-01", cotisation_a_jour: false, numero_adherent: "ADH-2024-0012", gestanet_periods: [] },
        { id: "adh-4", nom: "Bernard", prenom: "Sophie", email: "sophie.b@gmail.com", date_adhesion: "2025-03-05", cotisation_a_jour: true, numero_adherent: "ADH-2025-0003", gestanet_periods: ["2025-2026"] }
    ];

    // Seed Manifestations
    STATE.manifestations = [
        { id: "man-1", nom: "Loto Annuel du Foyer", date_debut: "2026-03-14", date_fin: "2026-03-14", lieu: "Salle des fêtes du village" },
        { id: "man-2", nom: "Tournoi Tennis d'Été", date_debut: "2026-07-15", date_fin: "2026-07-18", lieu: "Courts municipaux" },
        { id: "man-3", nom: "Fête de la Musique 2026", date_debut: "2026-06-21", date_fin: "2026-06-22", lieu: "Place de la Mairie" },
        { id: "man-fete-rurale", nom: "Fête Rurale", date_debut: "2026-08-15", date_fin: "2026-08-16", lieu: "Place du Village", special: true }
    ];

    // Seed Produits (Boissons)
    STATE.produits = [
        { id: "prod-1", nom_boisson: "Coca-Cola 33cl", quantite_stock: 120, seuil_alerte: 30, prix: 1.50 },
        { id: "prod-2", nom_boisson: "Bière Locale Blonde 25cl", quantite_stock: 18, seuil_alerte: 40, prix: 2.50 }, // Alert!
        { id: "prod-3", nom_boisson: "Jus d'Orange Bio 1L", quantite_stock: 8, seuil_alerte: 10, prix: 3.00 }, // Alert!
        { id: "prod-4", nom_boisson: "Eau Minérale 50cl", quantite_stock: 180, seuil_alerte: 40, prix: 1.00 }
    ];

    // Seed Investissements
    STATE.investissements = [
        { id: "inv-1", libelle: "Tondeuse Gazon Auto", date_acquisition: "2024-05-10", montant_achat: 1500.00, duree_amortissement_ans: 5, etat: "Neuf" },
        { id: "inv-2", libelle: "Réfrigérateur Buvette", date_acquisition: "2025-11-20", montant_achat: 450.00, duree_amortissement_ans: 3, etat: "Occasion" }
    ];

    // Seed Fête Rurale Specific Data
    STATE.feteRuraleStands = [
        { id: "fete-stand-1", nom: "Buvette Principale", fond_de_caisse: 200.00, manifestation_id: "man-fete-rurale" },
        { id: "fete-stand-2", nom: "Stand Restauration (Galettes/Crêpes)", fond_de_caisse: 150.00, manifestation_id: "man-fete-rurale" },
        { id: "fete-stand-3", nom: "Pêche aux canards", fond_de_caisse: 50.00, manifestation_id: "man-fete-rurale" },
        { id: "fete-stand-4", nom: "Tombola", fond_de_caisse: 100.00, manifestation_id: "man-fete-rurale" }
    ];

    STATE.feteRuraleReceipts = [
        { id: "fete-rec-1", stand_id: "fete-stand-1", date: "2026-08-15", montant: 450.00, comment: "Relève caisse après-midi", transaction_id: "tx-fete-r-1", manifestation_id: "man-fete-rurale" },
        { id: "fete-rec-2", stand_id: "fete-stand-1", date: "2026-08-15", montant: 620.00, comment: "Relève fin de journée", transaction_id: "tx-fete-r-2", manifestation_id: "man-fete-rurale" },
        { id: "fete-rec-3", stand_id: "fete-stand-2", date: "2026-08-15", montant: 380.00, comment: "Caisse restauration samedi", transaction_id: "tx-fete-r-3", manifestation_id: "man-fete-rurale" },
        { id: "fete-rec-4", stand_id: "fete-stand-4", date: "2026-08-15", montant: 290.00, comment: "Vente enveloppes et tickets", transaction_id: "tx-fete-r-4", manifestation_id: "man-fete-rurale" }
    ];

    STATE.feteRuraleExpenses = [
        { id: "fete-exp-1", description: "Achat viande et pain (charcuterie locale)", date: "2026-08-14", montant: 320.00, paye: true, moyen_payement: "Carte Bancaire", paye_a: "Boucherie Martin", categorie: "buffet", commentaire: "Facture payée par carte par le trésorier", scan: "", transaction_id: "tx-fete-e-1", manifestation_id: "man-fete-rurale" },
        { id: "fete-exp-2", description: "Prestation groupe de musique folklorique", date: "2026-08-15", montant: 450.00, paye: true, moyen_payement: "Virement", paye_a: "Association MusicArmor", categorie: "animation", commentaire: "Contrat d'engagement artistique", scan: "", transaction_id: "tx-fete-e-2", manifestation_id: "man-fete-rurale" }
    ];

    STATE.feteRuralePartners = [
        { id: "fete-part-1", entreprise: "Boulangerie du Centre", contact: "M. Lefèvre", suivi_par: "Jean Dupont", paye: true, moyen_payement: "Espèces", montant_sponsoring: 100.00, logo: "", transaction_id: "tx-fete-p-1", manifestation_id: "man-fete-rurale" },
        { id: "fete-part-2", entreprise: "Garage de l'Ouest", contact: "Mme. Renard", suivi_par: "Marie Curie", paye: false, moyen_payement: "Virement", montant_sponsoring: 150.00, logo: "", transaction_id: "", manifestation_id: "man-fete-rurale" }
    ];

    // Seed Transactions
    STATE.transactions = [
        { id: "tx-1", date_transaction: "2026-01-15", description: "Cotisation annuelle Jean Dupont", type_flux: "Recette", montant: 20.00, quantite: 1, prix: 20.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-1", adherent_id: "adh-1", manifestation_id: "", investissement_id: "", produit_id: "" },
        { id: "tx-2", date_transaction: "2026-01-16", description: "Cotisation annuelle Marie Curie", type_flux: "Recette", montant: 20.00, quantite: 1, prix: 20.00, paye: true, moyen_payement: "Chèque", categorie_id: "cat-1", adherent_id: "adh-2", manifestation_id: "", investissement_id: "", produit_id: "" },
        { id: "tx-3", date_transaction: "2026-03-14", description: "Ventes Entrées Loto 2026", type_flux: "Recette", montant: 1450.00, quantite: 290, prix: 5.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-13", adherent_id: "", manifestation_id: "man-1", investissement_id: "", produit_id: "" },
        { id: "tx-4", date_transaction: "2026-03-14", description: "Ventes Buvette Loto 2026", type_flux: "Recette", montant: 820.00, quantite: 1, prix: 820.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-1", investissement_id: "", produit_id: "" },
        { id: "tx-5", date_transaction: "2026-03-12", description: "Achat boissons Métro pour Loto", type_flux: "Dépense", montant: 320.00, quantite: 1, prix: 320.00, paye: true, moyen_payement: "Carte Bancaire", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-1", investissement_id: "", produit_id: "" },
        { id: "tx-6", date_transaction: "2026-03-13", description: "Location de la sonorisation Loto", type_flux: "Dépense", montant: 150.00, quantite: 1, prix: 150.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-12", adherent_id: "", manifestation_id: "man-1", investissement_id: "", produit_id: "" },
        { id: "tx-7", date_transaction: "2026-04-10", description: "Subvention communale annuelle", type_flux: "Recette", montant: 2500.00, quantite: 1, prix: 2500.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-2", adherent_id: "", manifestation_id: "", investissement_id: "", produit_id: "" },
        { id: "tx-8", date_transaction: "2026-05-15", description: "Achat engrais pour court de tennis", type_flux: "Dépense", montant: 85.00, quantite: 2, prix: 42.50, paye: true, moyen_payement: "Carte Bancaire", categorie_id: "cat-5", adherent_id: "", manifestation_id: "", investissement_id: "", produit_id: "" },
        { id: "tx-9", date_transaction: "2026-02-10", description: "Achat Réfrigérateur Réserve", type_flux: "Dépense", montant: 450.00, quantite: 1, prix: 450.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-8", adherent_id: "", manifestation_id: "", investissement_id: "inv-2", produit_id: "" },
        
        // Synced Fête Rurale Transactions
        { id: "tx-fete-r-1", date_transaction: "2026-08-15", description: "[Stand: Buvette Principale] Relève caisse après-midi", type_flux: "Recette", montant: 450.00, quantite: 1, prix: 450.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        { id: "tx-fete-r-2", date_transaction: "2026-08-15", description: "[Stand: Buvette Principale] Relève fin de journée", type_flux: "Recette", montant: 620.00, quantite: 1, prix: 620.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        { id: "tx-fete-r-3", date_transaction: "2026-08-15", description: "[Stand: Stand Restauration (Galettes/Crêpes)] Caisse restauration samedi", type_flux: "Recette", montant: 380.00, quantite: 1, prix: 380.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        { id: "tx-fete-r-4", date_transaction: "2026-08-15", description: "[Stand: Tombola] Vente enveloppes et tickets", type_flux: "Recette", montant: 290.00, quantite: 1, prix: 290.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-13", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        
        { id: "tx-fete-e-1", date_transaction: "2026-08-14", description: "[Dépense Fête] Achat viande et pain (charcuterie locale)", type_flux: "Dépense", montant: 320.00, quantite: 1, prix: 320.00, paye: true, moyen_payement: "Carte Bancaire", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        { id: "tx-fete-e-2", date_transaction: "2026-08-15", description: "[Dépense Fête] Prestation groupe de musique folklorique", type_flux: "Dépense", montant: 450.00, quantite: 1, prix: 450.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-12", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        
        { id: "tx-fete-p-1", date_transaction: "2026-08-12", description: "[Partenaire Fête] Boulangerie du Centre (Sponsoring)", type_flux: "Recette", montant: 100.00, quantite: 1, prix: 100.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-3", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" }
    ];

    // Seed Tennis Reservations (Map to active week dates dynamically so they display)
    const today = new Date();
    const mon = getMonday(today);
    
    const resDate1 = formatDate(addDays(mon, 0)); // Monday
    const resDate2 = formatDate(addDays(mon, 2)); // Wednesday
    const resDate3 = formatDate(addDays(mon, 4)); // Friday
    
    STATE.reservations = [
        { id: "res-1", date: resDate1, hour: "14", adherent_id: "adh-1" },
        { id: "res-2", date: resDate2, hour: "17", adherent_id: "adh-2" },
        { id: "res-3", date: resDate3, hour: "10", adherent_id: "adh-4" }
    ];

    // Seed Notes
    STATE.notes = [
        { id: "note-1", date_reunion: "2026-01-20", titre: "Assemblée Générale Annuelle", contenu: "Ordre du jour :\n1. Rapport moral du président.\n2. Bilan financier 2025 approuvé à l'unanimité.\n3. Projets 2026 : Achat tondeuse, loto en Mars, tournoi tennis en Juillet.\n4. Renouvellement des cotisations fixé à 20€ par membre.\n\nSecrétaire de séance : Marie Curie.", manifestation_id: "" },
        { id: "note-2", date_reunion: "2026-03-02", titre: "Préparation du Loto Annuel", contenu: "Décisions prises :\n- Ouverture des portes à 18h00, début des parties à 19h30.\n- Buvette gérée par Sophie et Jean. Commande de boissons chez Métro.\n- Lots principaux : Vélo électrique, Robot de cuisine, Bons d'achats.\n- Publicité : Affiches posées dans les commerces locaux.\n\nManifestation liée : Loto Annuel du Foyer.", manifestation_id: "man-1" }
    ];

    saveState();
    refreshAllViews();
}

function saveState() {
    try {
        localStorage.setItem("foyer_rural_db", JSON.stringify(STATE));
    } catch (e) {
        console.warn("LocalStorage saveState warning:", e);
    }
}

// --- Sync Views ---
let refreshDebounceTimer = null;
function debouncedRefreshAllViews() {
    if (refreshDebounceTimer) clearTimeout(refreshDebounceTimer);
    refreshDebounceTimer = setTimeout(() => {
        refreshAllViews();
    }, 60);
}

function refreshAllViews() {
    // Resolve current user profile
    const curUser = getCurrentUser();
    if (isCloudDb() && !curUser) {
        const loginScreen = document.getElementById("login-screen");
        if (loginScreen) {
            loginScreen.style.display = "flex";
            loginScreen.style.zIndex = "9999";
        }
        const appContainer = document.querySelector(".app-container");
        if (appContainer) appContainer.style.display = "none";
        return;
    }

    if (isCloudDb() && curUser && curUser.email) {
        const userEmail = curUser.email.toLowerCase();
        
        // Wait until both profiles AND masterAdminEmail are loaded before deciding
        if (!STATE.masterAdminEmailLoaded || !STATE.profilesLoaded) {
            STATE.currentUserProfile = null; // Not yet ready, treat as admin temporarily
        } else if (STATE.masterAdminEmail && userEmail === STATE.masterAdminEmail.toLowerCase()) {
            STATE.currentUserProfile = null; // Master admin
        } else {
            const profile = (STATE.profiles || []).find(p => p.email.toLowerCase() === userEmail);
            if (profile) {
                STATE.currentUserProfile = profile;
            } else {
                // Profile doc is not found but both lists are loaded: user was deleted/revoked!
                alert("Ce profil utilisateur a été supprimé ou n'est plus configuré. Accès révoqué.");
                logoutUser();
                return;
            }
        }
    } else {
        STATE.currentUserProfile = null;
    }

    // Normalize type_flux values to be accented "Dépense"
    if (STATE.transactions) {
        STATE.transactions.forEach(t => {
            if (t.type_flux === "Depense") {
                t.type_flux = "Dépense";
            }
        });
    }
    renderDashboard();
    renderAdherentsList();
    renderTennisCalendar();
    renderSalleReservations();
    renderTransactionsList();
    if (typeof renderFacturesTab === "function") renderFacturesTab();
    renderBilanAnnuel();
    renderManifestationsList();
    renderProduitsList();
    renderInvestissementsList();
    renderNotesList();
    populateSelectOptions();
    
    // Refresh sorting arrows
    updateSortIndicators('depenses');
    updateSortIndicators('recettes');
    updateSortIndicators('manifestations');
    updateSortIndicators('produits');
    updateSortIndicators('investissements');
    updateSortIndicators('adherents');
    
    // Refresh Settings Categories, Salle Types/Tarifs & Menu Visibility editors
    renderSettingsCategoriesList();
    renderSettingsSalleTypesList();
    renderSettingsSalleTarifsList();
    renderSettingsSalleChauffage();
    renderSettingsMenuTabsList();

    // Render Fête Rurale Panel
    renderFeteRurale();
    
    // Refresh user profiles list
    renderSettingsProfilesList();
    
    // Refresh Evolution Notes list
    renderEvolutionNotesList();
    
    // Refresh Partner Associations list
    renderSettingsPartnerAssocsList();

    // Refresh Shared Equipments list
    renderSettingsEquipmentsList();
    
    // Refresh bank reconciliation if active
    if (typeof refreshBankReconciliationIfActive === 'function') {
        refreshBankReconciliationIfActive();
    }

    // Apply role-based permissions to UI
    applyPermissionsToUI();
}

// --- Update Database status badge in UI ---
function updateDbStatusBadge() {
    const dot = document.getElementById("db-status-dot");
    const text = document.getElementById("db-status-text");
    const desc = document.getElementById("db-status-desc");
    const btnSync = document.getElementById("btn-sync-local-to-sb") || document.getElementById("btn-sync-local-to-fb");
    
    if (dbMode === 'supabase') {
        if (dot) dot.className = "status-dot online";
        if (text) text.innerText = "Mode Supabase Cloud";
        if (desc) desc.innerText = "PostgreSQL 17 en temps réel";
        if (btnSync) btnSync.style.display = "inline-flex";
    } else if (isCloudDb()) {
        if (dot) dot.className = "status-dot online";
        if (text) text.innerText = "Mode Firebase";
        if (desc) desc.innerText = "Synchronisé en temps réel";
        if (btnSync) btnSync.style.display = "none";
    } else {
        if (dot) dot.className = "status-dot";
        if (text) text.innerText = "Mode Local";
        if (desc) desc.innerText = "Données stockées sur ce PC";
        if (btnSync) btnSync.style.display = "inline-flex";
    }
}

// ============================================================================
// --- 2. ROUTING & TABS ---
// ============================================================================
function setupNavigation() {
    document.querySelectorAll(".nav-item").forEach(item => {
        item.addEventListener("click", (e) => {
            e.preventDefault();
            const tabId = item.getAttribute("data-tab");
            
            // Check global menu visibility setting (Settings tab is always accessible to admin)
            if (tabId !== "settings" && isTabGloballyHidden(tabId)) {
                return;
            }
            
            // Check permissions
            if (STATE.currentUserProfile && STATE.currentUserProfile.permissions) {
                const perm = STATE.currentUserProfile.permissions[tabId];
                if (perm === "masqué") {
                    alert("Accès non autorisé.");
                    return;
                }
            }
            
            // Remove active from all nav items and panes
            document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
            document.querySelectorAll(".tab-pane").forEach(p => p.classList.remove("active"));
            
            // Add active to clicked
            item.classList.add("active");
            document.getElementById(`tab-${tabId}`).classList.add("active");
            
            // Scroll to top of window and content container on tab change
            window.scrollTo(0, 0);
            const mainContent = document.querySelector(".main-content");
            if (mainContent) mainContent.scrollTop = 0;
            
            // Close mobile sidebar if open
            const sidebar = document.querySelector(".sidebar");
            if (sidebar && sidebar.classList.contains("open")) {
                toggleSidebarMenu();
            }
            
            // Fluid tab display initialization (avoid tearing down already mounted DOM tables)
            if (tabId === "dashboard") {
                if (financeChartInstance) financeChartInstance.resize();
                if (categoryChartInstance) categoryChartInstance.resize();
            } else if (tabId === "adherents") {
                const listBody = document.getElementById("adherents-table-body");
                if (!listBody || listBody.children.length === 0) renderAdherentsList();
            } else if (tabId === "tennis") {
                const calGrid = document.getElementById("tennis-calendar-grid");
                if (!calGrid || calGrid.children.length <= 8) renderTennisCalendar();
            } else if (tabId === "salle") {
                const salleCal = document.getElementById("salle-annual-calendar");
                if (!salleCal || salleCal.children.length === 0) renderSalleReservations();
            } else if (tabId === "factures") {
                if (typeof renderFacturesTab === "function") renderFacturesTab();
            } else if (tabId === "bilan") {
                const bilanTable = document.getElementById("bilan-recettes-categories");
                if (!bilanTable || bilanTable.children.length === 0) renderBilanAnnuel();
            } else if (tabId === "reserve") {
                const listBody = document.getElementById("produits-table-body");
                if (!listBody || listBody.children.length === 0) renderProduitsList();
            } else if (tabId === "fete-rurale") {
                const standsGrid = document.getElementById("fete-stands-grid");
                if (!standsGrid || standsGrid.children.length === 0) renderFeteRurale();
            } else if (tabId === "settings") {
                if (typeof fetchSupabaseQuotaUsage === "function") {
                    fetchSupabaseQuotaUsage(false);
                }
            }
            
            safeCreateIcons();
        });
    });
}

function toggleSidebarMenu() {
    const width = window.innerWidth;
    
    if (width <= 768) {
        // Mobile layout: slide in/out fixed drawer
        const sidebar = document.querySelector(".sidebar");
        const backdrop = document.getElementById("sidebar-backdrop");
        if (sidebar) {
            const isOpening = !sidebar.classList.contains("open");
            if (isOpening) {
                sidebar.classList.add("open");
                if (backdrop) {
                    backdrop.classList.add("active");
                }
            } else {
                sidebar.classList.remove("open");
                if (backdrop) {
                    backdrop.classList.remove("active");
                }
            }
        }
    } else {
        // Desktop layout: collapse/expand sidebar
        const appContainer = document.querySelector(".app-container");
        if (appContainer) {
            appContainer.classList.toggle("sidebar-collapsed");
            const isCollapsed = appContainer.classList.contains("sidebar-collapsed");
            localStorage.setItem("foyer_sidebar_collapsed", isCollapsed ? "true" : "false");
        }
    }
}

function setupSubNavigation() {
    document.querySelectorAll(".sub-tab-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const subtabId = btn.getAttribute("data-subtab");
            
            // Active state of buttons
            btn.parentElement.querySelectorAll(".sub-tab-btn").forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            
            // Display active panel
            const parentPane = btn.closest(".tab-pane");
            parentPane.querySelectorAll(".accounting-sub-pane").forEach(p => p.classList.remove("active"));
            const targetSubPane = parentPane.querySelector(`#subtab-${subtabId}`);
            if (targetSubPane) {
                targetSubPane.classList.add("active");
                const tableResp = targetSubPane.querySelector(".table-responsive");
                if (tableResp) tableResp.scrollLeft = 0;
            }
            
            safeCreateIcons();
        });
    });
}

// ============================================================================
// --- 3. MODALS MANAGER ---
// ============================================================================
const MODAL_TAB_MAP = {
    'modal-adherent': 'adherents',
    'modal-transaction': 'comptabilite',
    'modal-manifestation': 'manifestations',
    'modal-produit': 'reserve',
    'modal-investissement': 'investissements',
    'modal-tennis': 'tennis',
    'modal-salle': 'salle',
    'modal-inventory': 'reserve',
    'modal-invoice': 'comptabilite',
    'modal-fete-stand': 'manifestations',
    'modal-fete-receipt': 'manifestations',
    'modal-fete-expense': 'manifestations',
    'modal-pick-manif-expense': 'manifestations',
    'modal-fete-partner': 'manifestations',
    'modal-fete-viewer': 'manifestations'
};

function applyPermissionsToModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    
    const tabId = MODAL_TAB_MAP[modalId];
    if (!tabId) return;
    
    const canWrite = hasWritePermission(tabId);
    
    // Hide/show save or delete buttons inside modal
    const actionBtns = modal.querySelectorAll("button[type='submit'], .btn-primary, .btn-danger, .btn-success, input[type='submit']");
    actionBtns.forEach(btn => {
        const onclick = btn.getAttribute("onclick") || "";
        if (onclick.includes("closeModal") || onclick.includes("cancel")) return;
        
        if (!canWrite) {
            btn.style.setProperty("display", "none", "important");
        } else {
            btn.style.removeProperty("display");
        }
    });
    
    // Disable/enable inputs, selects, textareas inside modal
    const inputs = modal.querySelectorAll("input, select, textarea");
    inputs.forEach(input => {
        if (!canWrite) {
            input.disabled = true;
            input.readOnly = true;
        } else {
            input.disabled = false;
            input.readOnly = false;
        }
    });
}

function openModal(id) {
    const el = document.getElementById(id);
    if (el) {
        if (id === 'modal-transaction') {
            populateSelectOptions();
            const qteEl = document.getElementById("transaction-quantite");
            if (qteEl && (!qteEl.value || qteEl.value === '0')) {
                qteEl.value = '1';
            }
        }
        el.classList.add("active");
        applyPermissionsToModal(id);
    }
}

function closeModal(id) {
    document.getElementById(id).classList.remove("active");
    // Clear forms when closing
    if (id === 'modal-adherent') document.getElementById("form-adherent").reset();
    if (id === 'modal-transaction') {
        document.getElementById("form-transaction").reset();
        const qteEl = document.getElementById("transaction-quantite");
        if (qteEl) qteEl.value = '1';
    }
    if (id === 'modal-manifestation') document.getElementById("form-manifestation").reset();
    if (id === 'modal-produit') document.getElementById("form-produit").reset();
    if (id === 'modal-investissement') document.getElementById("form-investissement").reset();
    if (id === 'modal-salle') document.getElementById("form-salle").reset();
}

// ============================================================================
// --- 4. TABLEAU DE BORD (DASHBOARD) RENDERING ---
// ============================================================================
function renderDashboard() {
    // 1. Calculate stats
    // Paid transactions or total balance
    let cash = 0;
    STATE.transactions.forEach(t => {
        if (t.paye && isDateInPeriod(t.date_transaction, STATE.currentPeriod)) {
            if (t.type_flux === "Recette") {
                cash += Number(t.montant);
            } else {
                if (t.manifestation_id) {
                    cash += Number(t.montant); // Reallocated to manifestation: credited back to general compta
                } else {
                    cash -= Number(t.montant);
                }
            }
        }
    });
    document.getElementById("dash-cash").innerText = cash.toFixed(2) + " €";
    
    // Up to date cotisants count of the current period
    const activeMembersCount = STATE.adherents.filter(a => isAdherentCotisationUpToDate(a)).length;
    document.getElementById("dash-members").innerText = activeMembersCount;
    
    // Beverage stock alerts count
    const lowStockCount = STATE.produits.filter(p => p.quantite_stock <= p.seuil_alerte).length;
    document.getElementById("dash-stock-alerts").innerText = lowStockCount;
    
    // Active reservations in the next 7 days
    const todayStr = formatDate(new Date());
    const sevenDaysLater = addDays(new Date(), 7);
    const bookingsNext7Days = STATE.reservations.filter(r => {
        return r.date >= todayStr && r.date <= formatDate(sevenDaysLater);
    }).length;
    document.getElementById("dash-tennis").innerText = bookingsNext7Days;

    // 2. Load alerts lists
    renderDashboardAlerts(lowStockCount, activeMembersCount);

    // 3. Render recent transactions in active period
    const recentTxBody = document.getElementById("dash-recent-transactions");
    if (recentTxBody) {
        const sortedTx = [...STATE.transactions]
            .filter(t => isDateInPeriod(t.date_transaction, STATE.currentPeriod))
            .sort((a,b) => new Date(b.date_transaction) - new Date(a.date_transaction))
            .slice(0, 5);
        if (sortedTx.length === 0) {
            recentTxBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted);">Aucune transaction récente</td></tr>`;
        } else {
            let txHtml = '';
            sortedTx.forEach(t => {
                const dateStr = formatDateFrench(new Date(t.date_transaction));
                let targetManifId = t.manifestation_id;
                if (!targetManifId) {
                    const linkedExp = (STATE.feteRuraleExpenses || []).find(e => e.transaction_id === t.id || e.reserve_transaction_id === t.id);
                    if (linkedExp && linkedExp.manifestation_id) targetManifId = linkedExp.manifestation_id;
                }
                const isReallocated = t.type_flux === "Dépense" && (!!targetManifId || Number(t.montant) < 0);
                const amountColor = (t.type_flux === "Recette" || isReallocated) ? "color: #059669;" : "color: var(--danger);";
                const absAmt = Math.abs(Number(t.montant)).toFixed(2);
                const displayAmt = isReallocated ? `-${absAmt} €` : `${t.type_flux === "Recette" ? "+" : "-"} ${absAmt} €`;
                const cleanDesc = (t.description || "").replace(/^\[Déduction Réserve\]\s*/i, "").trim();
                let manifBadge = "";
                if (targetManifId) {
                    const m = (STATE.manifestations || []).find(man => man.id === targetManifId);
                    const mName = m ? m.nom : "Manifestation";
                    manifBadge = ` <span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #059669; border: 1px solid rgba(16, 185, 129, 0.3); font-size: 0.7rem; font-weight: 600;">🎪 ${mName} (Déduit)</span>`;
                }
                txHtml += `
                    <tr>
                        <td>${dateStr}</td>
                        <td>${cleanDesc}${manifBadge}</td>
                        <td style="${amountColor} font-weight: 600;">${displayAmt}</td>
                    </tr>
                `;
            });
            recentTxBody.innerHTML = txHtml;
        }
    }

    // 4. Render charts
    renderDashboardCharts();
}

function renderDashboardAlerts(lowStocks, activeMembers) {
    const alertsList = document.getElementById("dash-alerts-list");
    if (!alertsList) return;
    let alertsHtml = '';

    // Stock alert
    if (lowStocks > 0 && !isTabGloballyHidden("reserve")) {
        alertsHtml += `
            <div style="background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.2); border-radius: var(--border-radius); padding: 14px; display: flex; align-items: center; justify-content: space-between;">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <i data-lucide="beer" style="color: var(--warning);"></i>
                    <div>
                        <div style="font-weight: 600;">Alerte de Stock boissons</div>
                        <div style="font-size: 0.8rem; color: var(--text-muted);">${lowStocks} produit(s) en dessous du seuil critique.</div>
                    </div>
                </div>
                <button class="btn btn-secondary btn-icon-only" onclick="document.querySelector('[data-tab=reserve]').click();"><i data-lucide="chevron-right"></i></button>
            </div>
        `;
    }

    // Overdue cotisations alerts
    const unpaidMembers = STATE.adherents.filter(a => !a.cotisation_a_jour);
    if (unpaidMembers.length > 0 && !isTabGloballyHidden("adherents")) {
        alertsHtml += `
            <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: var(--border-radius); padding: 14px; display: flex; align-items: center; justify-content: space-between;">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <i data-lucide="users" style="color: var(--danger);"></i>
                    <div>
                        <div style="font-weight: 600;">Cotisations en retard</div>
                        <div style="font-size: 0.8rem; color: var(--text-muted);">${unpaidMembers.length} adhérent(s) n'ont pas régularisé leur cotisation.</div>
                    </div>
                </div>
                <button class="btn btn-secondary btn-icon-only" onclick="document.querySelector('[data-tab=adherents]').click();"><i data-lucide="chevron-right"></i></button>
            </div>
        `;
    }

    // Unpaid transactions alerts in active period
    const unpaidTransactionsCount = STATE.transactions.filter(t => !t.paye && isDateInPeriod(t.date_transaction, STATE.currentPeriod)).length;
    if (unpaidTransactionsCount > 0 && !isTabGloballyHidden("comptabilite")) {
        alertsHtml += `
            <div style="background: rgba(99, 102, 241, 0.1); border: 1px solid rgba(99, 102, 241, 0.2); border-radius: var(--border-radius); padding: 14px; display: flex; align-items: center; justify-content: space-between;">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <i data-lucide="clock" style="color: var(--primary);"></i>
                    <div>
                        <div style="font-weight: 600;">Factures / Transactions en attente</div>
                        <div style="font-size: 0.8rem; color: var(--text-muted);">${unpaidTransactionsCount} transaction(s) saisie(s) non réglée(s).</div>
                    </div>
                </div>
                <button class="btn btn-secondary btn-icon-only" onclick="document.querySelector('[data-tab=comptabilite]').click();"><i data-lucide="chevron-right"></i></button>
            </div>
        `;
    }

    // Supabase quota alert if DB or Storage exceeds 75% (exact Supabase measurement, admin only)
    if (!STATE.currentUserProfile && typeof QUOTA_STATE !== "undefined" && QUOTA_STATE && QUOTA_STATE.mode === "exact" && QUOTA_STATE.data) {
        const dbPct = (Number(QUOTA_STATE.data.db_bytes || 0) / SUPABASE_FREE_QUOTAS.dbBytes) * 100;
        const stPct = (Number(QUOTA_STATE.data.storage_bytes || 0) / SUPABASE_FREE_QUOTAS.storageBytes) * 100;
        if (dbPct >= 75 || stPct >= 75) {
            const isCritical = dbPct >= 85 || stPct >= 85;
            const bg = isCritical ? "rgba(239, 68, 68, 0.1)" : "rgba(245, 158, 11, 0.1)";
            const border = isCritical ? "rgba(239, 68, 68, 0.25)" : "rgba(245, 158, 11, 0.25)";
            const iconColor = isCritical ? "var(--danger)" : "var(--warning)";
            const details = [];
            if (dbPct >= 75) details.push(`Base de données : ${Math.round(dbPct)}% (${formatBytesFR(QUOTA_STATE.data.db_bytes)} / 500 Mo)`);
            if (stPct >= 75) details.push(`Stockage fichiers : ${Math.round(stPct)}% (${formatBytesFR(QUOTA_STATE.data.storage_bytes)} / 1 Go)`);
            alertsHtml += `
                <div style="background: ${bg}; border: 1px solid ${border}; border-radius: var(--border-radius); padding: 14px; display: flex; align-items: center; justify-content: space-between;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <i data-lucide="hard-drive" style="color: ${iconColor};"></i>
                        <div>
                            <div style="font-weight: 600;">${isCritical ? "Quota Supabase critique — libérer de la place" : "Quota Supabase à surveiller"}</div>
                            <div style="font-size: 0.8rem; color: var(--text-muted);">${details.join(" • ")}</div>
                        </div>
                    </div>
                    <button class="btn btn-secondary btn-icon-only" onclick="document.querySelector('[data-tab=settings]').click();"><i data-lucide="chevron-right"></i></button>
                </div>
            `;
        }
    }

    if (!alertsHtml) {
        alertsHtml = `<div style="text-align: center; color: var(--text-muted); padding: 20px;">Aucune alerte en cours. Le Foyer est parfaitement géré !</div>`;
    }

    alertsList.innerHTML = alertsHtml;
}

function renderDashboardCharts() {
    if (typeof Chart === 'undefined') {
        console.warn("Chart.js is not loaded. Skipping chart rendering.");
        return;
    }
    const dashTab = document.getElementById("tab-dashboard");
    if (!dashTab || !dashTab.classList.contains("active")) {
        return;
    }

    // Destroy previous instances to avoid memory leaks
    if (financeChartInstance) financeChartInstance.destroy();
    if (categoryChartInstance) categoryChartInstance.destroy();

    // 1. Chart: Revenues vs Expenses by Month (aligned with fiscal period: Oct to Sept)
    const months = ["Oct", "Nov", "Déc", "Janv", "Févr", "Mars", "Avr", "Mai", "Juin", "Juil", "Août", "Sept"];
    let recByMonth = Array(12).fill(0);
    let depByMonth = Array(12).fill(0);

    STATE.transactions.forEach(t => {
        if (t.paye && isDateInPeriod(t.date_transaction, STATE.currentPeriod)) {
            const d = new Date(t.date_transaction);
            const mIndex = getPeriodMonthIndex(d);
            if (t.type_flux === "Recette") recByMonth[mIndex] += Number(t.montant);
            else depByMonth[mIndex] += Number(t.montant);
        }
    });

    const ctxFinance = document.getElementById("financeChart").getContext("2d");
    financeChartInstance = new Chart(ctxFinance, {
        type: 'bar',
        data: {
            labels: months,
            datasets: [
                {
                    label: 'Recettes',
                    data: recByMonth,
                    backgroundColor: '#10b981',
                    borderRadius: 4
                },
                {
                    label: 'Dépenses',
                    data: depByMonth,
                    backgroundColor: '#ef4444',
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            resizeDelay: 100,
            animation: false,
            plugins: {
                legend: { labels: { color: '#475569' } }
            },
            scales: {
                x: { ticks: { color: '#64748b' }, grid: { display: false } },
                y: { ticks: { color: '#64748b' }, grid: { color: '#f1f5f9' } }
            }
        }
    });

    // 2. Chart: Category distribution (filtered by period)
    let categoryData = {};
    STATE.transactions.forEach(t => {
        if (t.paye && isDateInPeriod(t.date_transaction, STATE.currentPeriod)) {
            const cat = STATE.categories.find(c => c.id === t.categorie_id);
            const label = cat ? cat.libelle : "Autre";
            categoryData[label] = (categoryData[label] || 0) + Number(t.montant);
        }
    });

    const categoryLabels = Object.keys(categoryData);
    const categoryValues = Object.values(categoryData);

    const ctxCategory = document.getElementById("categoryChart").getContext("2d");
    categoryChartInstance = new Chart(ctxCategory, {
        type: 'doughnut',
        data: {
            labels: categoryLabels.length > 0 ? categoryLabels : ["Aucune donnée"],
            datasets: [{
                data: categoryValues.length > 0 ? categoryValues : [1],
                backgroundColor: [
                    '#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#8b5cf6', '#3b82f6', '#14b8a6'
                ],
                borderWidth: 2,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            resizeDelay: 100,
            animation: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: '#475569', boxWidth: 12 }
                }
            }
        }
    });
}

// ============================================================================
// --- 5. ADHERENTS (MEMBERS) MANAGEMENT ---
// ============================================================================
function isAdherentCotisationUpToDate(a) {
    if (isDateInPeriod(a.date_adhesion, STATE.currentPeriod) && a.cotisation_a_jour) {
        return true;
    }
    return STATE.transactions.some(t => 
        t.adherent_id === a.id && 
        t.categorie_id === "cat-1" && 
        t.paye && 
        isDateInPeriod(t.date_transaction, STATE.currentPeriod)
    );
}

function renderAdherentsList() {
    const listBody = document.getElementById("adherents-table-body");
    if (!listBody) return;
    listBody.innerHTML = "";

    const searchInput = document.getElementById("search-adherent");
    const searchVal = searchInput ? searchInput.value.toLowerCase().trim() : "";
    const filterCotisEl = document.getElementById("filter-cotisation");
    const filterCotis = filterCotisEl ? filterCotisEl.value : "all";

    const filtered = STATE.adherents.filter(a => {
        const nom = (a.nom || "").toLowerCase();
        const prenom = (a.prenom || "").toLowerCase();
        const email = (a.email || "").toLowerCase();
        const num = (a.numero_adherent || "").toLowerCase();
        const full1 = `${nom} ${prenom}`;
        const full2 = `${prenom} ${nom}`;

        const matchesSearch = !searchVal || (
            nom.includes(searchVal) || 
            prenom.includes(searchVal) || 
            email.includes(searchVal) ||
            num.includes(searchVal) ||
            full1.includes(searchVal) ||
            full2.includes(searchVal)
        );
        let matchesFilter = true;
        const upToDate = isAdherentCotisationUpToDate(a);
        if (filterCotis === "up-to-date") matchesFilter = upToDate === true;
        if (filterCotis === "overdue") matchesFilter = upToDate === false;
        
        return matchesSearch && matchesFilter;
    });

    // Dynamic sorting
    const sortField = (SORTS.adherents && SORTS.adherents.field) ? SORTS.adherents.field : 'nom';
    const sortDirection = (SORTS.adherents && SORTS.adherents.direction === 'desc') ? -1 : 1;

    filtered.sort((a, b) => {
        if (sortField === 'nom') {
            const nomA = (a.nom || "").trim();
            const nomB = (b.nom || "").trim();
            if (!nomA && nomB) return 1;
            if (nomA && !nomB) return -1;
            const compNom = nomA.localeCompare(nomB, 'fr', { sensitivity: 'base' });
            if (compNom !== 0) return compNom * sortDirection;
            const prenomA = (a.prenom || "").trim();
            const prenomB = (b.prenom || "").trim();
            return prenomA.localeCompare(prenomB, 'fr', { sensitivity: 'base' }) * sortDirection;
        } else if (sortField === 'numero_adherent') {
            const numA = (a.numero_adherent || "").trim();
            const numB = (b.numero_adherent || "").trim();
            if (!numA && numB) return 1;
            if (numA && !numB) return -1;
            return numA.localeCompare(numB, 'fr', { numeric: true, sensitivity: 'base' }) * sortDirection;
        } else if (sortField === 'email') {
            const emailA = (a.email || "").trim().toLowerCase();
            const emailB = (b.email || "").trim().toLowerCase();
            if (!emailA && emailB) return 1;
            if (emailA && !emailB) return -1;
            return emailA.localeCompare(emailB, 'fr', { sensitivity: 'base' }) * sortDirection;
        } else if (sortField === 'date_adhesion') {
            const timeA = a.date_adhesion ? new Date(a.date_adhesion).getTime() : 0;
            const timeB = b.date_adhesion ? new Date(b.date_adhesion).getTime() : 0;
            if (timeA !== timeB) return (timeA - timeB) * sortDirection;
            return (a.nom || "").trim().localeCompare((b.nom || "").trim(), 'fr', { sensitivity: 'base' }) * sortDirection;
        } else if (sortField === 'cotisation') {
            const cotisA = isAdherentCotisationUpToDate(a) ? 1 : 0;
            const cotisB = isAdherentCotisationUpToDate(b) ? 1 : 0;
            if (cotisA !== cotisB) return (cotisA - cotisB) * sortDirection;
            return (a.nom || "").trim().localeCompare((b.nom || "").trim(), 'fr', { sensitivity: 'base' }) * sortDirection;
        } else if (sortField === 'gestanet') {
            const isGestA = (a.gestanet_periods && a.gestanet_periods.includes(STATE.currentPeriod)) ? 1 : 0;
            const isGestB = (b.gestanet_periods && b.gestanet_periods.includes(STATE.currentPeriod)) ? 1 : 0;
            if (isGestA !== isGestB) return (isGestA - isGestB) * sortDirection;
            return (a.nom || "").trim().localeCompare((b.nom || "").trim(), 'fr', { sensitivity: 'base' }) * sortDirection;
        } else {
            const valA = (a[sortField] || "").toString().toLowerCase();
            const valB = (b[sortField] || "").toString().toLowerCase();
            if (valA < valB) return -1 * sortDirection;
            if (valA > valB) return 1 * sortDirection;
            return 0;
        }
    });

    if (filtered.length === 0) {
        listBody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 32px;">Aucun adhérent ne correspond aux critères</td></tr>`;
        updateSortIndicators('adherents');
        return;
    }

    let rowsHtml = '';
    filtered.forEach(a => {
        const dateStr = a.date_adhesion ? formatDateFrench(new Date(a.date_adhesion)) : '--';
        const upToDate = isAdherentCotisationUpToDate(a);
        const badgeClass = upToDate ? 'badge-success' : 'badge-danger';
        const badgeLabel = upToDate ? 'À Jour' : 'En retard';
        
        const isGestanet = a.gestanet_periods && a.gestanet_periods.includes(STATE.currentPeriod);
        const gestanetBadgeClass = isGestanet ? 'badge-success' : 'badge-danger';
        const gestanetBadgeLabel = isGestanet ? 'À Jour' : 'Non à Jour';
        
        const nomFormatted = (a.nom || '').trim();
        const prenomFormatted = (a.prenom || '').trim();
        const displayName = (nomFormatted || prenomFormatted)
            ? `<span style="font-weight: 600;">${nomFormatted.toUpperCase()}</span> ${prenomFormatted}`.trim()
            : '--';

        rowsHtml += `
            <tr>
                <td style="font-weight: 600; color: var(--text-muted); font-family: monospace;">${a.numero_adherent || '--'}</td>
                <td style="font-weight: 500;">${displayName}</td>
                <td>${a.email || '--'}</td>
                <td>${dateStr}</td>
                <td>
                    <span class="badge ${badgeClass}" style="cursor: pointer;" onclick="toggleAdherentCotisation('${a.id}')" title="Cliquer pour basculer le statut de cotisation">
                        ${badgeLabel}
                    </span>
                </td>
                <td>
                    <span class="badge ${gestanetBadgeClass}" style="cursor: pointer;" onclick="toggleAdherentGestanet('${a.id}')" title="Cliquer pour basculer le statut Gestanet">
                        ${gestanetBadgeLabel}
                    </span>
                </td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-icon-only" onclick="generateMembershipInvoice('${a.id}')" title="Éditer la facture de cotisation">
                            <i data-lucide="file-text" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" onclick="editAdherent('${a.id}')" title="Modifier">
                            <i data-lucide="edit-3" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" style="color: var(--danger);" onclick="deleteAdherent('${a.id}')" title="Supprimer">
                            <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });
    listBody.innerHTML = rowsHtml;
    
    safeCreateIcons();
    updateSortIndicators('adherents');
}

function saveAdherent(e) {
    e.preventDefault();
    if (!hasWritePermission("adherents")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("adherent-id").value;
    const numero_adherent = document.getElementById("adherent-numero").value.trim();
    const nom = document.getElementById("adherent-nom").value.trim();
    const prenom = document.getElementById("adherent-prenom").value.trim();
    const email = document.getElementById("adherent-email").value.trim();
    const date_adhesion = document.getElementById("adherent-date").value;
    const cotisation_a_jour = document.getElementById("adherent-cotisation").checked;
    const gestanetChecked = document.getElementById("adherent-gestanet").checked;

    // Retrieve or initialize gestanet_periods
    let gestanet_periods = [];
    if (id) {
        const existing = STATE.adherents.find(item => item.id === id);
        if (existing && existing.gestanet_periods) {
            gestanet_periods = [...existing.gestanet_periods];
        }
    }
    if (gestanetChecked) {
        if (!gestanet_periods.includes(STATE.currentPeriod)) {
            gestanet_periods.push(STATE.currentPeriod);
        }
    } else {
        gestanet_periods = gestanet_periods.filter(p => p !== STATE.currentPeriod);
    }

    const data = { numero_adherent, nom, prenom, email, date_adhesion, cotisation_a_jour, gestanet_periods };

    if (isCloudDb()) {
        if (id) {
            db.collection("adherents").doc(id).update(data)
                .then(() => closeModal("modal-adherent"))
                .catch(err => alert("Erreur d'enregistrement: " + err));
        } else {
            db.collection("adherents").add(data)
                .then(docRef => {
                    if (cotisation_a_jour) {
                        db.collection("transactions").add({
                            date_transaction: date_adhesion || new Date().toISOString().split('T')[0],
                            description: `Cotisation annuelle ${prenom} ${nom}`,
                            type_flux: "Recette",
                            montant: getCotisationAmount(),
                            quantite: 1,
                            prix: getCotisationAmount(),
                            paye: true,
                            moyen_payement: "Espèces",
                            categorie_id: "cat-1",
                            adherent_id: docRef.id,
                            manifestation_id: null,
                            investissement_id: null,
                            produit_id: null
                        }).catch(e => console.error("Error logging cotisation transaction:", e));
                    }
                    closeModal("modal-adherent");
                })
                .catch(err => alert("Erreur d'enregistrement: " + err));
        }
    } else {
        if (id) {
            const idx = STATE.adherents.findIndex(a => a.id === id);
            STATE.adherents[idx] = { id, ...data };
        } else {
            const newId = "adh-" + Date.now();
            STATE.adherents.push({ id: newId, ...data });
            
            // Automatically log cotisation transaction if checked and new member
            if (cotisation_a_jour) {
                const txId = "tx-" + Date.now();
                STATE.transactions.push({
                    id: txId,
                    date_transaction: date_adhesion,
                    description: `Cotisation annuelle ${prenom} ${nom}`,
                    type_flux: "Recette",
                    montant: getCotisationAmount(),
                    quantite: 1,
                    prix: getCotisationAmount(),
                    paye: true,
                    moyen_payement: "Espèces",
                    categorie_id: "cat-1",
                    adherent_id: newId,
                    manifestation_id: "",
                    investissement_id: "",
                    produit_id: ""
                });
            }
        }
        saveState();
        closeModal("modal-adherent");
        refreshAllViews();
    }
}

function editAdherent(id) {
    const a = STATE.adherents.find(item => item.id === id);
    if (!a) return;
    
    document.getElementById("adherent-id").value = a.id;
    document.getElementById("adherent-numero").value = a.numero_adherent || "";
    document.getElementById("adherent-nom").value = a.nom;
    document.getElementById("adherent-prenom").value = a.prenom;
    document.getElementById("adherent-email").value = a.email;
    document.getElementById("adherent-date").value = a.date_adhesion;
    document.getElementById("adherent-cotisation").checked = isAdherentCotisationUpToDate(a);
    document.getElementById("adherent-gestanet").checked = a.gestanet_periods && a.gestanet_periods.includes(STATE.currentPeriod);
    
    document.getElementById("adherent-modal-title").innerText = "Modifier l'Adhérent";
    openModal("modal-adherent");
}

function deleteAdherent(id) {
    if (!hasWritePermission("adherents")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (!confirm("Voulez-vous vraiment supprimer cet adhérent ? Cela supprimera également ses réservations de court.")) return;
    
    if (isCloudDb()) {
        // Delete reservations linked
        STATE.reservations.filter(r => r.adherent_id === id).forEach(r => {
            db.collection("reservations").doc(r.id).delete();
        });
        db.collection("adherents").doc(id).delete()
            .catch(err => alert("Erreur de suppression: " + err));
    } else {
        STATE.adherents = STATE.adherents.filter(a => a.id !== id);
        STATE.reservations = STATE.reservations.filter(r => r.adherent_id !== id);
        saveState();
        refreshAllViews();
    }
}

function toggleAdherentCotisation(id) {
    if (!hasWritePermission("adherents")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const a = STATE.adherents.find(item => item.id === id);
    if (!a) return;
    
    const wasUpToDate = isAdherentCotisationUpToDate(a);
    const newVal = !wasUpToDate;
    
    if (isCloudDb()) {
        db.collection("adherents").doc(id).update({ cotisation_a_jour: newVal });
        if (newVal) {
            const todayStr = formatDate(new Date());
            db.collection("transactions").add({
                date_transaction: todayStr,
                description: `Cotisation annuelle ${a.prenom} ${a.nom}`,
                type_flux: "Recette",
                montant: getCotisationAmount(),
                quantite: 1,
                prix: getCotisationAmount(),
                paye: true,
                moyen_payement: "Espèces",
                categorie_id: "cat-1",
                adherent_id: a.id,
                manifestation_id: "",
                investissement_id: "",
                produit_id: ""
            });
        }
    } else {
        a.cotisation_a_jour = newVal;
        
        if (newVal) {
            const todayStr = formatDate(new Date());
            STATE.transactions.push({
                id: "tx-" + Date.now(),
                date_transaction: todayStr,
                description: `Cotisation annuelle ${a.prenom} ${a.nom}`,
                type_flux: "Recette",
                montant: getCotisationAmount(),
                quantite: 1,
                prix: getCotisationAmount(),
                paye: true,
                moyen_payement: "Espèces",
                categorie_id: "cat-1",
                adherent_id: a.id,
                manifestation_id: "",
                investissement_id: "",
                produit_id: ""
            });
        } else {
            STATE.transactions = STATE.transactions.filter(t => 
                !(t.adherent_id === a.id && 
                  t.categorie_id === "cat-1" && 
                  isDateInPeriod(t.date_transaction, STATE.currentPeriod))
            );
        }
        saveState();
        refreshAllViews();
    }
}

function openNewAdherentModal() {
    document.getElementById("form-adherent").reset();
    document.getElementById("adherent-id").value = "";
    document.getElementById("adherent-numero").value = "";
    document.getElementById("adherent-nom").value = "";
    document.getElementById("adherent-prenom").value = "";
    document.getElementById("adherent-email").value = "";
    document.getElementById("adherent-date").value = formatDate(new Date());
    document.getElementById("adherent-cotisation").checked = false;
    document.getElementById("adherent-gestanet").checked = false;
    document.getElementById("adherent-modal-title").innerText = "Nouvel Adhérent";
    openModal("modal-adherent");
}

function toggleAdherentGestanet(id) {
    if (!hasWritePermission("adherents")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const a = STATE.adherents.find(item => item.id === id);
    if (!a) return;
    
    if (!a.gestanet_periods) a.gestanet_periods = [];
    
    const isUpToDate = a.gestanet_periods.includes(STATE.currentPeriod);
    let newPeriods = [...a.gestanet_periods];
    
    if (isUpToDate) {
        newPeriods = newPeriods.filter(p => p !== STATE.currentPeriod);
    } else {
        newPeriods.push(STATE.currentPeriod);
    }
    
    if (isCloudDb()) {
        db.collection("adherents").doc(id).update({ gestanet_periods: newPeriods })
            .then(() => refreshAllViews())
            .catch(err => alert("Erreur d'enregistrement Gestanet: " + err));
    } else {
        a.gestanet_periods = newPeriods;
        saveState();
        refreshAllViews();
    }
}

// ============================================================================
// --- 6. TENNIS COURT RESERVATIONS (CALENDAR) ---
// ============================================================================
function setWeekStart(d) {
    currentWeekStartDate = getMonday(d);
    document.getElementById("calendar-week-title").innerText = "Semaine du " + formatDateFrench(currentWeekStartDate) + " au " + formatDateFrench(addDays(currentWeekStartDate, 6));
}

function changeWeek(direction) {
    setWeekStart(addDays(currentWeekStartDate, direction * 7));
    renderTennisCalendar();
}

function renderTennisCalendar() {
    const grid = document.getElementById("tennis-calendar-grid");
    if (!grid) return;
    let gridHtml = '';

    // 1. Time header cell
    gridHtml += `<div class="calendar-header-cell time-header">Heure</div>`;
    
    // 2. Day header cells (Mon - Sun)
    const daysShort = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
    for (let i = 0; i < 7; i++) {
        const dayDate = addDays(currentWeekStartDate, i);
        const dayLabel = daysShort[i] + " " + dayDate.getDate() + "/" + (dayDate.getMonth() + 1);
        gridHtml += `<div class="calendar-header-cell">${dayLabel}</div>`;
    }

    // 3. Grid slots (8:00 to 20:00)
    for (let hour = 8; hour <= 20; hour++) {
        // Time label column cell
        gridHtml += `<div class="calendar-time-cell">${hour}h00</div>`;
        
        // Cells for each of the 7 days
        for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
            const slotDateStr = formatDate(addDays(currentWeekStartDate, dayOffset));
            const slotHourStr = hour.toString();
            
            // Check if booked
            const booking = STATE.reservations.find(r => r.date === slotDateStr && r.hour === slotHourStr);
            
            if (booking) {
                const member = STATE.adherents.find(a => a.id === booking.adherent_id);
                const memberName = member ? `${member.prenom} ${member.nom}` : "Adhérent inconnu";
                gridHtml += `
                    <div class="calendar-day-cell booked" onclick="deleteTennisBooking('${booking.id}')" title="Cliquer pour supprimer la réservation">
                        <span>Réservé</span>
                        <span class="booked-adherent">${memberName}</span>
                    </div>
                `;
            } else {
                gridHtml += `
                    <div class="calendar-day-cell" onclick="openTennisBookingModal('${slotDateStr}', '${slotHourStr}')" title="Cliquer pour réserver">
                        +
                    </div>
                `;
            }
        }
    }
    grid.innerHTML = gridHtml;
}

function openTennisBookingModal(dateStr, hourStr) {
    const d = new Date(dateStr);
    const dayLabel = formatDateFrench(d);
    
    document.getElementById("tennis-booking-date").value = dateStr;
    document.getElementById("tennis-booking-hour").value = hourStr;
    document.getElementById("tennis-booking-label").innerText = `${dayLabel} à ${hourStr}h00 - ${Number(hourStr)+1}h00`;
    
    // Populate active cotisants dropdown
    const select = document.getElementById("tennis-booking-adherent");
    select.innerHTML = "";
    
    const activeMembers = STATE.adherents.filter(a => a.cotisation_a_jour);
    
    if (activeMembers.length === 0) {
        select.innerHTML = `<option value="">Aucun adhérent à jour de cotisation !</option>`;
    } else {
        activeMembers.forEach(a => {
            select.innerHTML += `<option value="${a.id}">${a.prenom} ${a.nom}</option>`;
        });
    }
    
    openModal("modal-tennis");
}

function saveTennisBooking(e) {
    e.preventDefault();
    if (!hasWritePermission("tennis")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const date = document.getElementById("tennis-booking-date").value;
    const hour = document.getElementById("tennis-booking-hour").value;
    const adherent_id = document.getElementById("tennis-booking-adherent").value;

    if (!adherent_id) {
        alert("Veuillez sélectionner un adhérent.");
        return;
    }

    const data = { date, hour, adherent_id };

    if (isCloudDb()) {
        db.collection("reservations").add(data)
            .then(() => closeModal("modal-tennis"))
            .catch(err => alert("Erreur: " + err));
    } else {
        const id = "res-" + Date.now();
        STATE.reservations.push({ id, ...data });
        saveState();
        closeModal("modal-tennis");
        refreshAllViews();
    }
}

function deleteTennisBooking(id) {
    if (!hasWritePermission("tennis")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (!confirm("Voulez-vous vraiment supprimer cette réservation ?")) return;

    if (isCloudDb()) {
        db.collection("reservations").doc(id).delete()
            .catch(err => alert("Erreur: " + err));
    } else {
        STATE.reservations = STATE.reservations.filter(r => r.id !== id);
        saveState();
        refreshAllViews();
    }
}

// ============================================================================
// --- 6b. SALLE DES FETES RESERVATIONS (ANNUAL 12-MONTH PLANNING) ---
// ============================================================================
const SALLE_MONTH_NAMES = [
    "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
    "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"
];
const SALLE_WEEKDAY_LETTERS = ["D", "L", "M", "M", "J", "V", "S"];
const DEFAULT_SALLE_RESERVATION_TYPES = [
    { id: "type-particulier", name: "Particulier / Famille", color: "#0284c7", legacyKey: "Particulier" },
    { id: "type-asso", name: "Association / Foyer", color: "#4f46e5", legacyKey: "Association / Foyer" },
    { id: "type-commune", name: "Commune / Mairie", color: "#059669", legacyKey: "Commune / Mairie" },
    { id: "type-mariage", name: "Mariage / Grande Fête", color: "#d97706", legacyKey: "Mariage / Fête" },
    { id: "type-reunion", name: "Réunion / AG", color: "#9333ea", legacyKey: "Réunion" },
    { id: "type-autre", name: "Autre", color: "#475569", legacyKey: "Autre" }
];

function normalizeSalleTypesList(rawList) {
    if (!Array.isArray(rawList) || rawList.length === 0) {
        return DEFAULT_SALLE_RESERVATION_TYPES.map(t => ({ ...t }));
    }
    const seenIds = new Set();
    const cleaned = [];
    rawList.forEach((item, idx) => {
        if (!item || typeof item !== "object") return;
        const name = String(item.name || item.label || item.key || "").trim();
        if (!name) return;
        let id = String(item.id || `type-${idx + 1}`).trim();
        while (seenIds.has(id)) id += "-dup";
        seenIds.add(id);
        cleaned.push({
            id,
            name,
            color: sanitizeSalleColor(item.color),
            legacyKey: item.legacyKey ? String(item.legacyKey).trim() : ""
        });
    });
    return cleaned.length > 0 ? cleaned : DEFAULT_SALLE_RESERVATION_TYPES.map(t => ({ ...t }));
}

function getSalleTypesList() {
    if (Array.isArray(STATE.salleTypes) && STATE.salleTypes.length > 0) {
        return STATE.salleTypes;
    }
    try {
        const stored = localStorage.getItem("foyer_salle_types");
        if (stored) {
            const parsed = JSON.parse(stored);
            STATE.salleTypes = normalizeSalleTypesList(parsed);
            return STATE.salleTypes;
        }
    } catch (e) {
        console.warn("Erreur lecture foyer_salle_types:", e);
    }
    STATE.salleTypes = DEFAULT_SALLE_RESERVATION_TYPES.map(t => ({ ...t }));
    return STATE.salleTypes;
}

function resolveSalleTypeConfig(typeValue) {
    const types = getSalleTypesList();
    if (!typeValue) return types[0] || null;
    const raw = String(typeValue).trim();
    const lower = raw.toLowerCase();

    // 1. Exact or case-insensitive match on current configured name
    let match = types.find(t => t.name === raw) || types.find(t => t.name.toLowerCase() === lower);
    if (match) return match;

    // 2. Fallback on legacyKey (existing reservations saved before type customization)
    match = types.find(t => t.legacyKey && t.legacyKey.toLowerCase() === lower);
    if (match) return match;

    // 3. Fallback on id
    match = types.find(t => t.id === raw);
    return match || null;
}

function getSalleTypeDisplayLabel(typeValue) {
    const resolved = resolveSalleTypeConfig(typeValue);
    if (resolved) return resolved.name;
    return typeValue || getSalleTypesList()[0]?.name || "Particulier / Famille";
}

function populateSalleTypeDropdowns() {
    const types = getSalleTypesList();

    const filterSel = document.getElementById("filter-salle-type");
    if (filterSel) {
        const prevVal = filterSel.value;
        let opts = `<option value="">Tous les types</option>`;
        types.forEach(t => {
            opts += `<option value="${escapeSalleHtml(t.name)}">${escapeSalleHtml(t.name)}</option>`;
        });
        filterSel.innerHTML = opts;
        if (prevVal) {
            const resolved = resolveSalleTypeConfig(prevVal);
            filterSel.value = resolved ? resolved.name : "";
        }
    }

    const modalSel = document.getElementById("salle-type");
    if (modalSel) {
        const prevVal = modalSel.value;
        let opts = "";
        types.forEach(t => {
            opts += `<option value="${escapeSalleHtml(t.name)}">${escapeSalleHtml(t.name)}</option>`;
        });
        modalSel.innerHTML = opts;
        if (prevVal) {
            const resolved = resolveSalleTypeConfig(prevVal);
            if (resolved) {
                modalSel.value = resolved.name;
            }
        }
        if (!modalSel.value && types[0]) {
            modalSel.value = types[0].name;
        }
        updateSalleTypeColorPreview(modalSel.value);
    }
}

function initSalleTypes() {
    getSalleTypesList();
    populateSalleTypeDropdowns();
    renderSettingsSalleTypesList();
}

async function persistSalleTypes(typesList) {
    const normalized = normalizeSalleTypesList(typesList);
    STATE.salleTypes = normalized;
    localStorage.setItem("foyer_salle_types", JSON.stringify(normalized));

    if (isCloudDb()) {
        try {
            await db.collection("settings").doc("app").set({ foyer_salle_types: normalized }, { merge: true });
        } catch (err) {
            console.error("Erreur synchronisation types de réservation:", err);
        }
    }

    populateSalleTypeDropdowns();
    renderSettingsSalleTypesList();
    renderSalleReservations();
}

async function syncRenamedOrRecoloredReservations(matchNames, newName, newColor) {
    if (!Array.isArray(STATE.salleReservations) || STATE.salleReservations.length === 0) return;
    const matchSet = new Set(matchNames.filter(Boolean).map(s => String(s).trim().toLowerCase()));
    const updatedList = [];

    STATE.salleReservations.forEach(r => {
        const curType = String(r.type_reservation || "").trim().toLowerCase();
        if (matchSet.has(curType)) {
            if (newName) r.type_reservation = newName;
            if (newColor) r.couleur = newColor;
            updatedList.push(r);
        }
    });

    if (updatedList.length === 0) return;

    try {
        if (dbMode === "supabase" && window.supabaseClient) {
            if (salleStorageMode === "table") {
                for (const res of updatedList) {
                    const payload = sanitizeForPostgres("salle_reservations", res);
                    await window.supabaseClient.from("salle_reservations").upsert(payload);
                }
            } else if (salleStorageMode === "settings_fallback") {
                await db.collection("settings").doc("salle_reservations").set({ items: STATE.salleReservations });
            }
        } else if (isCloudDb()) {
            for (const res of updatedList) {
                await db.collection("salleReservations").doc(res.id).set(res);
            }
        }
    } catch (err) {
        console.warn("Mise à jour en base des réservations liées au type:", err);
    }
    saveState();
}

function renderSettingsSalleTypesList() {
    const tbody = document.getElementById("settings-salle-types-list");
    if (!tbody) return;
    const types = getSalleTypesList();

    let html = "";
    types.forEach(t => {
        const canDelete = types.length > 1;
        const safeId = escapeSalleHtml(t.id);
        html += `
            <tr>
                <td>
                    <div class="salle-type-color-row">
                        <input type="color" value="${sanitizeSalleColor(t.color)}" class="salle-type-color-picker" aria-label="Couleur pour ${escapeSalleHtml(t.name)}" onchange="updateSalleTypeColorSetting('${safeId}', this.value)">
                        <span class="salle-type-hex">${sanitizeSalleColor(t.color)}</span>
                    </div>
                </td>
                <td>
                    <input type="text" value="${escapeSalleHtml(t.name)}" aria-label="Nom du type ${escapeSalleHtml(t.name)}" onchange="updateSalleTypeNameSetting('${safeId}', this)">
                </td>
                <td style="text-align: center;">
                    <button type="button" class="btn btn-secondary btn-icon-only" style="color: var(--danger); ${canDelete ? "" : "opacity: 0.35; cursor: not-allowed;"}" onclick="deleteSalleTypeSetting('${safeId}')" ${canDelete ? "" : "disabled"} title="${canDelete ? "Supprimer ce type" : "Au moins un type doit être conservé"}">
                        <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
                    </button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
    safeCreateIcons();
}

async function updateSalleTypeColorSetting(typeId, newColor) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        renderSettingsSalleTypesList();
        return;
    }
    const types = getSalleTypesList().map(t => ({ ...t }));
    const target = types.find(t => t.id === typeId);
    if (!target) return;

    const cleanColor = sanitizeSalleColor(newColor);
    target.color = cleanColor;

    await syncRenamedOrRecoloredReservations([target.name, target.legacyKey], null, cleanColor);
    await persistSalleTypes(types);
}

async function updateSalleTypeNameSetting(typeId, inputEl) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        renderSettingsSalleTypesList();
        return;
    }
    const types = getSalleTypesList().map(t => ({ ...t }));
    const target = types.find(t => t.id === typeId);
    if (!target) return;

    const newName = String(inputEl?.value || "").trim();
    if (!newName) {
        alert("Le nom du type de réservation ne peut pas être vide.");
        if (inputEl) inputEl.value = target.name;
        return;
    }

    const duplicate = types.some(t => t.id !== typeId && t.name.toLowerCase() === newName.toLowerCase());
    if (duplicate) {
        alert(`Le type "${newName}" existe déjà.`);
        if (inputEl) inputEl.value = target.name;
        return;
    }

    const oldName = target.name;
    if (oldName === newName) return;

    const matchNames = [oldName, target.legacyKey];
    target.name = newName;

    await syncRenamedOrRecoloredReservations(matchNames, newName, target.color);
    await persistSalleTypes(types);
}

async function addSalleTypeSetting(e) {
    e.preventDefault();
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    const nameInput = document.getElementById("new-salle-type-name");
    const colorInput = document.getElementById("new-salle-type-color");
    const name = String(nameInput?.value || "").trim();
    const color = sanitizeSalleColor(colorInput?.value || "#0ea5e9");

    if (!name) {
        alert("Veuillez saisir un nom pour le nouveau type.");
        return;
    }

    const types = getSalleTypesList().map(t => ({ ...t }));
    if (types.some(t => t.name.toLowerCase() === name.toLowerCase())) {
        alert(`Le type "${name}" existe déjà.`);
        return;
    }

    types.push({
        id: "type-" + Date.now() + "-" + Math.random().toString(36).substr(2, 4),
        name,
        color,
        legacyKey: ""
    });

    if (nameInput) nameInput.value = "";
    await persistSalleTypes(types);
}

async function deleteSalleTypeSetting(typeId) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    const types = getSalleTypesList().map(t => ({ ...t }));
    if (types.length <= 1) {
        alert("Vous devez conserver au moins un type de réservation.");
        return;
    }
    const target = types.find(t => t.id === typeId);
    if (!target) return;

    const remaining = types.filter(t => t.id !== typeId);
    const fallbackType = remaining[0];
    const impacted = (STATE.salleReservations || []).filter(r => {
        const resolved = resolveSalleTypeConfig(r.type_reservation);
        return resolved && resolved.id === typeId;
    });

    const warnMsg = impacted.length > 0
        ? `Supprimer le type "${target.name}" ?\n${impacted.length} réservation(s) existante(s) seront basculées vers "${fallbackType.name}".`
        : `Supprimer le type "${target.name}" ?`;
    if (!confirm(warnMsg)) return;

    if (impacted.length > 0) {
        await syncRenamedOrRecoloredReservations([target.name, target.legacyKey], fallbackType.name, fallbackType.color);
    }
    await persistSalleTypes(remaining);
}

async function resetSalleTypesSetting() {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    if (!confirm("Rétablir les 6 types de réservation et leurs couleurs d'origine ?")) return;
    await persistSalleTypes(DEFAULT_SALLE_RESERVATION_TYPES.map(t => ({ ...t })));
}

// ============================================================================
// --- SALLE DES FETES PREDEFINED TARIFFS (SETTINGS & MODAL PRESETS) ---
// ============================================================================
const DEFAULT_SALLE_TARIFS = [
    { id: "tarif-1j", label: "1 journée", montant: 50, caution: 0 },
    { id: "tarif-2j", label: "2 jours (Week-end)", montant: 80, caution: 0 },
    { id: "tarif-gratuit", label: "Gratuit / Association / Mairie", montant: 0, caution: 0 }
];

function normalizeSalleTarifsList(rawList) {
    if (!Array.isArray(rawList)) {
        return DEFAULT_SALLE_TARIFS.map(t => ({ ...t }));
    }
    const seenIds = new Set();
    const cleaned = [];
    rawList.forEach((item, idx) => {
        if (!item || typeof item !== "object") return;
        const label = String(item.label || item.nom || "").trim();
        if (!label) return;
        let id = String(item.id || `tarif-${idx + 1}`).trim();
        while (seenIds.has(id)) id += "-dup";
        seenIds.add(id);
        const montant = Math.max(0, Number(item.montant) || 0);
        const caution = Math.max(0, Number(item.caution) || 0);
        cleaned.push({ id, label, montant, caution });
    });
    return cleaned;
}

function getSalleTarifsList() {
    if (Array.isArray(STATE.salleTarifs)) {
        return STATE.salleTarifs;
    }
    try {
        const stored = localStorage.getItem("foyer_salle_tarifs");
        if (stored !== null) {
            STATE.salleTarifs = normalizeSalleTarifsList(JSON.parse(stored));
            return STATE.salleTarifs;
        }
    } catch (e) {
        console.warn("Erreur lecture foyer_salle_tarifs:", e);
    }
    STATE.salleTarifs = DEFAULT_SALLE_TARIFS.map(t => ({ ...t }));
    return STATE.salleTarifs;
}

function populateSalleTarifPresetsDropdown(explicitValue = null) {
    const sel = document.getElementById("salle-tarif-preset");
    if (!sel) return;
    const prevVal = explicitValue !== null ? explicitValue : sel.value;
    const tarifs = getSalleTarifsList();

    let opts = `<option value="">-- Tarif personnalisé / Saisie libre --</option>`;
    tarifs.forEach(t => {
        const amtStr = `${Number(t.montant || 0).toFixed(2)} €`;
        const cautionStr = Number(t.caution) > 0 ? ` (Caution ${Number(t.caution).toFixed(2)} €)` : "";
        opts += `<option value="${escapeSalleHtml(t.id)}">${escapeSalleHtml(t.label)} — ${amtStr}${cautionStr}</option>`;
    });
    sel.innerHTML = opts;

    if (prevVal && tarifs.some(t => t.id === prevVal)) {
        sel.value = prevVal;
    } else {
        sel.value = "";
    }
}

function syncSalleTarifPresetFromAmount() {
    const sel = document.getElementById("salle-tarif-preset");
    const tarifEl = document.getElementById("salle-tarif");
    const cautionEl = document.getElementById("salle-caution");
    if (!sel || !tarifEl) return;

    const rawTarif = tarifEl.value.trim();
    if (rawTarif === "") {
        sel.value = "";
        return;
    }
    const curTarif = Number(rawTarif) || 0;
    const curCaution = Number(cautionEl?.value) || 0;
    const tarifs = getSalleTarifsList();

    // Exact match on both montant and caution first, then montant-only if caution is empty/0
    const exactMatch = tarifs.find(t => Number(t.montant) === curTarif && Number(t.caution || 0) === curCaution)
        || tarifs.find(t => Number(t.montant) === curTarif && (Number(t.caution || 0) === 0 || curCaution === 0));
    sel.value = exactMatch ? exactMatch.id : "";
}

function onSalleTarifPresetChange() {
    const sel = document.getElementById("salle-tarif-preset");
    const tarifEl = document.getElementById("salle-tarif");
    const cautionEl = document.getElementById("salle-caution");
    if (!sel || !tarifEl) return;

    const presetId = sel.value;
    if (!presetId) {
        onSalleTarifOrPayChange();
        return;
    }
    const preset = getSalleTarifsList().find(t => t.id === presetId);
    if (preset) {
        tarifEl.value = Number(preset.montant || 0);
        if (cautionEl) {
            cautionEl.value = Number(preset.caution) > 0 ? Number(preset.caution) : "";
        }
    }
    onSalleTarifOrPayChange();
}

function onSalleTarifInputChange() {
    syncSalleTarifPresetFromAmount();
    onSalleTarifOrPayChange();
}

function initSalleTarifs() {
    getSalleTarifsList();
    populateSalleTarifPresetsDropdown();
    renderSettingsSalleTarifsList();
}

async function persistSalleTarifs(tarifsList) {
    const normalized = normalizeSalleTarifsList(tarifsList);
    STATE.salleTarifs = normalized;
    localStorage.setItem("foyer_salle_tarifs", JSON.stringify(normalized));

    if (isCloudDb()) {
        try {
            await db.collection("settings").doc("app").set({ foyer_salle_tarifs: normalized }, { merge: true });
        } catch (err) {
            console.error("Erreur synchronisation tarifs Salle des Fêtes:", err);
        }
    }

    populateSalleTarifPresetsDropdown();
    renderSettingsSalleTarifsList();
}

function renderSettingsSalleTarifsList() {
    const tbody = document.getElementById("settings-salle-tarifs-list");
    if (!tbody) return;
    const tarifs = getSalleTarifsList();

    if (tarifs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 16px;">Aucun tarif prédéfini configuré. Ajoutez-en un ci-dessous.</td></tr>`;
        return;
    }

    let html = "";
    tarifs.forEach(t => {
        const safeId = escapeSalleHtml(t.id);
        html += `
            <tr>
                <td>
                    <input type="text" value="${escapeSalleHtml(t.label)}" aria-label="Libellé du tarif ${escapeSalleHtml(t.label)}" onchange="updateSalleTarifFieldSetting('${safeId}', 'label', this)">
                </td>
                <td>
                    <input type="number" step="0.01" min="0" value="${Number(t.montant || 0)}" aria-label="Montant pour ${escapeSalleHtml(t.label)}" onchange="updateSalleTarifFieldSetting('${safeId}', 'montant', this)">
                </td>
                <td>
                    <input type="number" step="0.01" min="0" value="${Number(t.caution || 0)}" aria-label="Caution pour ${escapeSalleHtml(t.label)}" onchange="updateSalleTarifFieldSetting('${safeId}', 'caution', this)">
                </td>
                <td style="text-align: center;">
                    <button type="button" class="btn btn-secondary btn-icon-only" style="color: var(--danger);" onclick="deleteSalleTarifSetting('${safeId}')" title="Supprimer ce tarif">
                        <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
                    </button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
    safeCreateIcons();
}

async function updateSalleTarifFieldSetting(tarifId, field, inputEl) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        renderSettingsSalleTarifsList();
        return;
    }
    const tarifs = getSalleTarifsList().map(t => ({ ...t }));
    const target = tarifs.find(t => t.id === tarifId);
    if (!target) return;

    if (field === "label") {
        const newLabel = String(inputEl?.value || "").trim();
        if (!newLabel) {
            alert("Le libellé du tarif ne peut pas être vide.");
            if (inputEl) inputEl.value = target.label;
            return;
        }
        target.label = newLabel;
    } else if (field === "montant" || field === "caution") {
        const num = Math.max(0, Number(inputEl?.value) || 0);
        target[field] = num;
        if (inputEl) inputEl.value = num;
    }

    await persistSalleTarifs(tarifs);
}

async function addSalleTarifSetting(e) {
    e.preventDefault();
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    const labelEl = document.getElementById("new-salle-tarif-label");
    const montantEl = document.getElementById("new-salle-tarif-amount");
    const cautionEl = document.getElementById("new-salle-tarif-caution");

    const label = String(labelEl?.value || "").trim();
    const montant = Math.max(0, Number(montantEl?.value) || 0);
    const caution = Math.max(0, Number(cautionEl?.value) || 0);

    if (!label) {
        alert("Veuillez saisir le libellé de la formule / durée.");
        return;
    }

    const tarifs = getSalleTarifsList().map(t => ({ ...t }));
    tarifs.push({
        id: "tarif-" + Date.now() + "-" + Math.random().toString(36).substr(2, 4),
        label,
        montant,
        caution
    });

    if (labelEl) labelEl.value = "";
    if (montantEl) montantEl.value = "";
    if (cautionEl) cautionEl.value = "";
    await persistSalleTarifs(tarifs);
}

async function deleteSalleTarifSetting(tarifId) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    const tarifs = getSalleTarifsList().map(t => ({ ...t }));
    const target = tarifs.find(t => t.id === tarifId);
    if (!target) return;
    if (!confirm(`Supprimer le tarif "${target.label}" (${Number(target.montant || 0).toFixed(2)} €) ?`)) return;

    await persistSalleTarifs(tarifs.filter(t => t.id !== tarifId));
}

async function resetSalleTarifsSetting() {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    if (!confirm("Rétablir les tarifs prédéfinis d'origine (1 journée = 50 €, 2 jours = 80 €, Gratuit = 0 €) ?")) return;
    await persistSalleTarifs(DEFAULT_SALLE_TARIFS.map(t => ({ ...t })));
}

// ============================================================================
// --- SALLE DES FETES HEATING (CHAUFFAGE MAIRIE) CONFIGURATION & HELPERS ---
// ============================================================================
const DEFAULT_SALLE_CHAUFFAGE_CONFIG = {
    unitPrice: 0,
    unitLabel: "kWh",
    defaultAmount: 0
};

function normalizeSalleChauffageConfig(raw) {
    if (!raw || typeof raw !== "object") {
        return { ...DEFAULT_SALLE_CHAUFFAGE_CONFIG };
    }
    const unitPrice = Math.max(0, Number(raw.unitPrice) || 0);
    const unitLabel = String(raw.unitLabel || "kWh").trim() || "kWh";
    const defaultAmount = Math.max(0, Number(raw.defaultAmount) || 0);
    return { unitPrice, unitLabel, defaultAmount };
}

function getSalleChauffageConfig() {
    if (STATE.salleChauffageConfig && typeof STATE.salleChauffageConfig === "object") {
        return normalizeSalleChauffageConfig(STATE.salleChauffageConfig);
    }
    try {
        const stored = localStorage.getItem("foyer_salle_chauffage_config");
        if (stored !== null) {
            STATE.salleChauffageConfig = normalizeSalleChauffageConfig(JSON.parse(stored));
            return STATE.salleChauffageConfig;
        }
    } catch (e) {
        console.warn("Erreur lecture foyer_salle_chauffage_config:", e);
    }
    STATE.salleChauffageConfig = { ...DEFAULT_SALLE_CHAUFFAGE_CONFIG };
    return STATE.salleChauffageConfig;
}

function initSalleChauffageSetting() {
    getSalleChauffageConfig();
    getSalleChauffageFallbackMap();
    renderSettingsSalleChauffage();
}

function renderSettingsSalleChauffage() {
    const cfg = getSalleChauffageConfig();
    const unitPriceEl = document.getElementById("setting-salle-chauffage-unit-price");
    const unitLabelEl = document.getElementById("setting-salle-chauffage-unit-label");
    const defaultAmtEl = document.getElementById("setting-salle-chauffage-default");
    if (unitPriceEl) unitPriceEl.value = cfg.unitPrice > 0 ? cfg.unitPrice : "";
    if (unitLabelEl) unitLabelEl.value = cfg.unitLabel || "kWh";
    if (defaultAmtEl) defaultAmtEl.value = cfg.defaultAmount > 0 ? cfg.defaultAmount : "";
}

async function persistSalleChauffageConfig(cfg) {
    const normalized = normalizeSalleChauffageConfig(cfg);
    STATE.salleChauffageConfig = normalized;
    localStorage.setItem("foyer_salle_chauffage_config", JSON.stringify(normalized));

    if (isCloudDb()) {
        try {
            await db.collection("settings").doc("app").set({ foyer_salle_chauffage_config: normalized }, { merge: true });
        } catch (err) {
            console.error("Erreur synchronisation config chauffage Salle:", err);
        }
    }
    renderSettingsSalleChauffage();
    updateSalleChauffageReleveHelper();
}

async function saveSalleChauffageSettings() {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        renderSettingsSalleChauffage();
        return;
    }
    const unitPrice = Math.max(0, Number(document.getElementById("setting-salle-chauffage-unit-price")?.value) || 0);
    const unitLabel = String(document.getElementById("setting-salle-chauffage-unit-label")?.value || "kWh").trim() || "kWh";
    const defaultAmount = Math.max(0, Number(document.getElementById("setting-salle-chauffage-default")?.value) || 0);
    await persistSalleChauffageConfig({ unitPrice, unitLabel, defaultAmount });
}

async function resetSalleChauffageSetting() {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    if (!confirm("Réinitialiser les paramètres de chauffage de la Salle des Fêtes ?")) return;
    await persistSalleChauffageConfig({ ...DEFAULT_SALLE_CHAUFFAGE_CONFIG });
}

function getSalleChauffageFallbackMap() {
    if (STATE.salleChauffageById && typeof STATE.salleChauffageById === "object") {
        return STATE.salleChauffageById;
    }
    try {
        const stored = localStorage.getItem("foyer_salle_chauffage_by_id");
        if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && typeof parsed === "object") {
                STATE.salleChauffageById = parsed;
                return STATE.salleChauffageById;
            }
        }
    } catch (e) {
        console.warn("Erreur lecture foyer_salle_chauffage_by_id:", e);
    }
    STATE.salleChauffageById = {};
    return STATE.salleChauffageById;
}

async function saveSalleChauffageFallbackEntry(resId, amount, persistCloud = true) {
    if (!resId) return;
    const map = { ...getSalleChauffageFallbackMap() };
    const cleanAmt = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
    if (cleanAmt > 0) {
        map[resId] = cleanAmt;
    } else {
        delete map[resId];
    }
    STATE.salleChauffageById = map;
    localStorage.setItem("foyer_salle_chauffage_by_id", JSON.stringify(map));

    if (persistCloud && isCloudDb()) {
        try {
            await db.collection("settings").doc("app").set({ foyer_salle_chauffage_by_id: map }, { merge: true });
        } catch (err) {
            console.warn("Erreur sauvegarde fallback chauffage:", err);
        }
    }
}

function getReservationChauffageAmount(r) {
    if (!r) return 0;
    if (r.chauffage !== undefined && r.chauffage !== null && r.chauffage !== "") {
        return Math.max(0, Number(r.chauffage) || 0);
    }
    const map = getSalleChauffageFallbackMap();
    if (r.id && map[r.id] !== undefined) {
        return Math.max(0, Number(map[r.id]) || 0);
    }
    return 0;
}

function applySalleChauffageFallback(list) {
    if (!Array.isArray(list)) return [];
    const map = getSalleChauffageFallbackMap();
    return list.map(item => {
        if (!item || typeof item !== "object") return item;
        if ((item.chauffage === undefined || item.chauffage === null) && item.id && map[item.id] !== undefined) {
            return { ...item, chauffage: Math.max(0, Number(map[item.id]) || 0) };
        }
        return item;
    });
}

function updateSalleChauffageReleveHelper() {
    const cfg = getSalleChauffageConfig();
    const box = document.getElementById("salle-chauffage-releve-box");
    const rateHint = document.getElementById("salle-chauffage-rate-hint");
    const titleEl = document.getElementById("salle-chauffage-releve-title");
    if (rateHint) {
        rateHint.textContent = cfg.unitPrice > 0
            ? `(${cfg.unitPrice.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")} € / ${cfg.unitLabel})`
            : "";
    }
    if (box) {
        box.style.display = cfg.unitPrice > 0 ? "block" : "none";
    }
    if (titleEl && cfg.unitPrice > 0) {
        titleEl.textContent = `Calcul rapide depuis le relevé (${cfg.unitPrice} € / ${cfg.unitLabel})`;
    }
}

function onSalleChauffageReleveInput() {
    const cfg = getSalleChauffageConfig();
    const debEl = document.getElementById("salle-chauffage-index-debut");
    const finEl = document.getElementById("salle-chauffage-index-fin");
    const prevEl = document.getElementById("salle-chauffage-conso-preview");
    const chaufEl = document.getElementById("salle-chauffage");
    if (!debEl || !finEl || !prevEl) return;

    const rawDeb = debEl.value.trim();
    const rawFin = finEl.value.trim();
    if (rawDeb === "" || rawFin === "") {
        prevEl.textContent = "—";
        return;
    }
    const deb = Number(rawDeb) || 0;
    const fin = Number(rawFin) || 0;
    const conso = Math.max(0, fin - deb);
    const total = Math.round(conso * (cfg.unitPrice || 0) * 100) / 100;
    prevEl.textContent = `${conso.toFixed(2).replace(/\.00$/, "")} ${cfg.unitLabel} = ${total.toFixed(2)} €`;
    if (chaufEl) {
        chaufEl.value = total > 0 ? total.toFixed(2) : "0";
        onSalleTarifOrPayChange();
    }
}

const SALLE_SQL_MIGRATION = `-- Migration Supabase : Planning de réservation de la Salle des Fêtes
CREATE TABLE IF NOT EXISTS public.salle_reservations (
    id text PRIMARY KEY,
    date_debut date NOT NULL,
    date_fin date NOT NULL,
    titre text NOT NULL,
    locataire text,
    telephone text,
    email text,
    type_reservation text DEFAULT 'Particulier',
    statut text DEFAULT 'Confirmée',
    couleur text DEFAULT '#4f46e5',
    heure_debut text,
    heure_fin text,
    tarif numeric DEFAULT 0,
    chauffage numeric DEFAULT 0,
    caution numeric DEFAULT 0,
    commentaire text,
    transaction_id text,
    moyen_payement text DEFAULT 'Virement',
    paye boolean DEFAULT false,
    num_cheque text,
    cheque_encaisse boolean DEFAULT false,
    moyen_payement_info text,
    created_at timestamptz DEFAULT now()
);

ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS transaction_id text;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS moyen_payement text DEFAULT 'Virement';
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS paye boolean DEFAULT false;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS num_cheque text;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS cheque_encaisse boolean DEFAULT false;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS moyen_payement_info text;
ALTER TABLE public.salle_reservations ADD COLUMN IF NOT EXISTS chauffage numeric DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_salle_reservations_dates
    ON public.salle_reservations (date_debut, date_fin);

ALTER TABLE public.salle_reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read salle_reservations" ON public.salle_reservations;
CREATE POLICY "Authenticated users can read salle_reservations"
    ON public.salle_reservations FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert salle_reservations" ON public.salle_reservations;
CREATE POLICY "Authenticated users can insert salle_reservations"
    ON public.salle_reservations FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update salle_reservations" ON public.salle_reservations;
CREATE POLICY "Authenticated users can update salle_reservations"
    ON public.salle_reservations FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can delete salle_reservations" ON public.salle_reservations;
CREATE POLICY "Authenticated users can delete salle_reservations"
    ON public.salle_reservations FOR DELETE TO authenticated USING (true);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'salle_reservations'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.salle_reservations;
    END IF;
END $$;`;

let salleActiveYear = new Date().getFullYear();
let salleStorageMode = 'local'; // 'table', 'settings_fallback', 'local'
let salleSyncUnsub = null;

function getSalleColorForType(typeReservation) {
    const resolved = resolveSalleTypeConfig(typeReservation);
    if (resolved) return sanitizeSalleColor(resolved.color);
    const first = getSalleTypesList()[0];
    return first ? sanitizeSalleColor(first.color) : "#0284c7";
}

function escapeSalleHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function sanitizeSalleColor(color) {
    const c = String(color || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(c) ? c : "#0284c7";
}

function getSalleContrastColor(hex) {
    const clean = sanitizeSalleColor(hex).slice(1);
    const r = parseInt(clean.substr(0, 2), 16);
    const g = parseInt(clean.substr(2, 2), 16);
    const b = parseInt(clean.substr(4, 2), 16);
    const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
    return yiq >= 155 ? "#0f172a" : "#ffffff";
}

function formatYmdParts(year, monthIndex, day) {
    const m = String(monthIndex + 1).padStart(2, "0");
    const d = String(day).padStart(2, "0");
    return `${year}-${m}-${d}`;
}

function formatYmdDisplayFr(ymd) {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || "";
    const [y, m, d] = ymd.split("-");
    return `${d}/${m}/${y}`;
}

function isMissingSalleColumnError(err, colName) {
    if (!err) return false;
    const msg = String(err.message || err.details || "").toLowerCase();
    return (err.code === "PGRST204" || err.code === "42703") && msg.includes(String(colName || "").toLowerCase());
}

function isMissingSalleTableError(err) {
    if (!err) return false;
    if (isMissingSalleColumnError(err, "chauffage")) return false;
    const msg = String(err.message || err.details || "").toLowerCase();
    return err.code === "PGRST205" || err.code === "42P01" || msg.includes("salle_reservations") || msg.includes("schema cache");
}

function updateSalleSupabaseNotice() {
    const notice = document.getElementById("salle-supabase-notice");
    if (!notice) return;
    notice.style.display = (dbMode === "supabase" && salleStorageMode === "settings_fallback") ? "flex" : "none";
}

async function startSalleReservationsSync() {
    if (typeof salleSyncUnsub === "function") {
        salleSyncUnsub();
        salleSyncUnsub = null;
    }
    if (!window.supabaseClient || dbMode !== "supabase") {
        salleStorageMode = "local";
        updateSalleSupabaseNotice();
        return;
    }

    try {
        const { data, error } = await window.supabaseClient.from("salle_reservations").select("*");
        if (!error) {
            salleStorageMode = "table";
            let items = Array.isArray(data) ? data : [];

            // Auto-migrate any items previously saved in settings fallback
            try {
                const { data: fbDoc } = await window.supabaseClient
                    .from("settings")
                    .select("data")
                    .eq("id", "salle_reservations")
                    .maybeSingle();
                const fbItems = fbDoc?.data?.items;
                if (Array.isArray(fbItems) && fbItems.length > 0) {
                    const existingIds = new Set(items.map(i => i.id));
                    const toMigrate = fbItems.filter(i => i && i.id && !existingIds.has(i.id));
                    for (const item of toMigrate) {
                        const payload = sanitizeForPostgres("salle_reservations", item);
                        const { error: upErr } = await window.supabaseClient.from("salle_reservations").upsert(payload);
                        if (!upErr) items.push(payload);
                    }
                    await window.supabaseClient.from("settings").upsert({
                        id: "salle_reservations",
                        data: { items: [] },
                        updated_at: new Date().toISOString()
                    });
                }
            } catch (migErr) {
                console.warn("Salle fallback migration note:", migErr);
            }

            STATE.salleReservations = applySalleChauffageFallback(items);
            updateSalleSupabaseNotice();
            debouncedRefreshAllViews();

            const chName = `ch_col_salle_reservations_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
            const ch = window.supabaseClient.channel(chName)
                .on("postgres_changes", { event: "*", schema: "public", table: "salle_reservations" }, async () => {
                    const { data: refreshed } = await window.supabaseClient.from("salle_reservations").select("*");
                    if (refreshed) {
                        STATE.salleReservations = applySalleChauffageFallback(refreshed);
                        debouncedRefreshAllViews();
                    }
                })
                .subscribe();

            salleSyncUnsub = () => window.supabaseClient.removeChannel(ch);
            activeCloudListeners.push(salleSyncUnsub);
            return;
        }

        if (isMissingSalleTableError(error)) {
            console.warn("Table public.salle_reservations absente -> utilisation du mode compatibilité Supabase (settings).");
            salleStorageMode = "settings_fallback";
            updateSalleSupabaseNotice();
            salleSyncUnsub = db.collection("settings").doc("salle_reservations").onSnapshot(doc => {
                const docData = doc && doc.exists ? doc.data() : null;
                STATE.salleReservations = applySalleChauffageFallback(Array.isArray(docData?.items) ? docData.items : []);
                debouncedRefreshAllViews();
            }, err => {
                console.warn("Salle fallback listen warning:", err);
            });
            activeCloudListeners.push(salleSyncUnsub);
        } else {
            console.error("Salle Supabase init error:", error);
        }
    } catch (err) {
        console.error("startSalleReservationsSync error:", err);
    }
}

async function syncSalleReservationsFromSupabaseOnce() {
    if (!window.supabaseClient) return;
    const { data, error } = await window.supabaseClient.from("salle_reservations").select("*");
    if (!error && data) {
        salleStorageMode = "table";
        STATE.salleReservations = applySalleChauffageFallback(data);
        updateSalleSupabaseNotice();
        return;
    }
    if (isMissingSalleTableError(error)) {
        salleStorageMode = "settings_fallback";
        const doc = await db.collection("settings").doc("salle_reservations").get();
        STATE.salleReservations = applySalleChauffageFallback((doc.exists && Array.isArray(doc.data()?.items)) ? doc.data().items : []);
        updateSalleSupabaseNotice();
    }
}

async function retrySalleTableConnection(fromModal = false) {
    if (!window.supabaseClient) {
        alert("Supabase n'est pas connecté.");
        return;
    }
    await startSalleReservationsSync();
    if (salleStorageMode === "table") {
        if (fromModal) closeModal("modal-salle-sql");
        alert("Table Supabase `salle_reservations` détectée et synchronisée avec succès !");
        refreshAllViews();
    } else {
        alert("La table `public.salle_reservations` n'est pas encore créée dans Supabase. Copiez et exécutez le script SQL dans Supabase SQL Editor puis réessayez.");
    }
}

function openSalleSqlModal() {
    const textarea = document.getElementById("salle-sql-preview");
    if (textarea) textarea.value = SALLE_SQL_MIGRATION;
    openModal("modal-salle-sql");
    safeCreateIcons();
}

async function copySalleSqlToClipboard() {
    try {
        await navigator.clipboard.writeText(SALLE_SQL_MIGRATION);
        alert("Script SQL copié dans le presse-papiers !");
    } catch (e) {
        const textarea = document.getElementById("salle-sql-preview");
        if (textarea) {
            textarea.select();
            document.execCommand("copy");
            alert("Script SQL copié !");
        }
    }
}

function changeSalleYear(delta) {
    salleActiveYear += delta;
    renderSalleReservations();
}

function setSalleYear(year) {
    salleActiveYear = Number(year) || new Date().getFullYear();
    renderSalleReservations();
}

function getFilteredSalleReservations() {
    const search = (document.getElementById("search-salle")?.value || "").trim().toLowerCase();
    const typeFilter = document.getElementById("filter-salle-type")?.value || "";
    const hideCancelled = document.getElementById("salle-hide-cancelled")?.checked ?? true;
    const filterTypeCfg = typeFilter ? resolveSalleTypeConfig(typeFilter) : null;

    return (STATE.salleReservations || []).filter(r => {
        if (hideCancelled && r.statut === "Annulée") return false;
        if (typeFilter) {
            const resTypeCfg = resolveSalleTypeConfig(r.type_reservation);
            const matchesId = filterTypeCfg && resTypeCfg && filterTypeCfg.id === resTypeCfg.id;
            const matchesRaw = (r.type_reservation || "") === typeFilter;
            if (!matchesId && !matchesRaw) return false;
        }
        if (search) {
            const displayType = getSalleTypeDisplayLabel(r.type_reservation);
            const hay = `${r.titre || ""} ${r.locataire || ""} ${r.type_reservation || ""} ${displayType} ${r.commentaire || ""}`.toLowerCase();
            if (!hay.includes(search)) return false;
        }
        return true;
    });
}

function renderSalleReservations() {
    const calContainer = document.getElementById("salle-annual-calendar");
    const listBody = document.getElementById("salle-reservations-table-body");
    if (!calContainer && !listBody) return;

    const year = salleActiveYear;
    const yearStart = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;
    const todayStr = formatDate(new Date());

    const titleEl = document.getElementById("salle-calendar-year-title");
    if (titleEl) titleEl.innerText = `Planning Annuel ${year}`;
    const kpiYearEl = document.getElementById("salle-kpi-year-label");
    if (kpiYearEl) kpiYearEl.innerText = `Réservations (${year})`;
    const listTitleEl = document.getElementById("salle-list-title");
    if (listTitleEl) listTitleEl.innerText = `Liste des Réservations (${year})`;

    updateSalleSupabaseNotice();

    // 1. Compute KPIs for all active (non-cancelled) bookings overlapping the active year
    const allYearActive = (STATE.salleReservations || []).filter(r => {
        if (!r.date_debut) return false;
        const dEnd = r.date_fin || r.date_debut;
        return r.statut !== "Annulée" && r.date_debut <= yearEnd && dEnd >= yearStart;
    });

    const occupiedDaysSet = new Set();
    let optionsCount = 0;
    let totalRevenue = 0;
    let totalChauffage = 0;

    allYearActive.forEach(r => {
        if (r.statut === "Option / En attente") optionsCount++;
        const chaufVal = getReservationChauffageAmount(r);
        totalRevenue += (Number(r.tarif) || 0) + chaufVal;
        totalChauffage += chaufVal;

        const startClamp = r.date_debut < yearStart ? yearStart : r.date_debut;
        const rawEnd = r.date_fin || r.date_debut;
        const endClamp = rawEnd > yearEnd ? yearEnd : rawEnd;

        const [sy, sm, sd] = startClamp.split("-").map(Number);
        const [ey, em, ed] = endClamp.split("-").map(Number);
        let cur = new Date(sy, sm - 1, sd);
        const endDate = new Date(ey, em - 1, ed);
        let guard = 0;
        while (cur <= endDate && guard < 370) {
            occupiedDaysSet.add(formatYmdParts(cur.getFullYear(), cur.getMonth(), cur.getDate()));
            cur.setDate(cur.getDate() + 1);
            guard++;
        }
    });

    const kpiTotalEl = document.getElementById("salle-kpi-total");
    if (kpiTotalEl) kpiTotalEl.innerText = allYearActive.length;
    const kpiDaysEl = document.getElementById("salle-kpi-days");
    if (kpiDaysEl) kpiDaysEl.innerText = occupiedDaysSet.size;
    const kpiOptionsEl = document.getElementById("salle-kpi-options");
    if (kpiOptionsEl) kpiOptionsEl.innerText = optionsCount;
    const kpiRevEl = document.getElementById("salle-kpi-revenue");
    if (kpiRevEl) kpiRevEl.innerText = `${totalRevenue.toFixed(2)} €`;
    const kpiChaufEl = document.getElementById("salle-kpi-chauffage");
    if (kpiChaufEl) kpiChaufEl.innerText = `${totalChauffage.toFixed(2)} €`;

    // 2. Index filtered bookings by day for the selected year
    const filteredBookings = getFilteredSalleReservations()
        .filter(r => {
            if (!r.date_debut) return false;
            const dEnd = r.date_fin || r.date_debut;
            return r.date_debut <= yearEnd && dEnd >= yearStart;
        })
        .sort((a, b) => (a.date_debut || "").localeCompare(b.date_debut || ""));

    const dayMap = {};
    const monthBookingSets = Array.from({ length: 12 }, () => new Set());

    filteredBookings.forEach(r => {
        const startClamp = r.date_debut < yearStart ? yearStart : r.date_debut;
        const rawEnd = r.date_fin || r.date_debut;
        const endClamp = rawEnd > yearEnd ? yearEnd : rawEnd;

        const [sy, sm, sd] = startClamp.split("-").map(Number);
        const [ey, em, ed] = endClamp.split("-").map(Number);
        let cur = new Date(sy, sm - 1, sd);
        const endDate = new Date(ey, em - 1, ed);
        let guard = 0;
        while (cur <= endDate && guard < 370) {
            const mIdx = cur.getMonth();
            const dStr = formatYmdParts(cur.getFullYear(), mIdx, cur.getDate());
            if (!dayMap[dStr]) dayMap[dStr] = [];
            dayMap[dStr].push(r);
            monthBookingSets[mIdx].add(r.id);
            cur.setDate(cur.getDate() + 1);
            guard++;
        }
    });

    // 3. Render 12-column annual table (31 rows x 12 months)
    if (calContainer) {
        let html = `<table class="salle-annual-table"><thead><tr><th class="salle-corner-col">J</th>`;
        for (let m = 0; m < 12; m++) {
            const cnt = monthBookingSets[m].size;
            const badge = cnt > 0 ? `<span class="salle-month-count" title="${cnt} réservation(s)">${cnt}</span>` : "";
            html += `<th>${SALLE_MONTH_NAMES[m]}${badge}</th>`;
        }
        html += `</tr></thead><tbody>`;

        const monthDaysCount = Array.from({ length: 12 }, (_, m) => new Date(year, m + 1, 0).getDate());

        for (let day = 1; day <= 31; day++) {
            html += `<tr><td class="salle-day-num">${day}</td>`;
            for (let m = 0; m < 12; m++) {
                if (day > monthDaysCount[m]) {
                    html += `<td class="salle-day-cell salle-day-invalid"></td>`;
                    continue;
                }

                const dateObj = new Date(year, m, day);
                const dow = dateObj.getDay();
                const isWeekend = (dow === 0 || dow === 6);
                const dateStr = formatYmdParts(year, m, day);
                const isToday = (dateStr === todayStr);
                const dayBookings = dayMap[dateStr] || [];

                const classes = ["salle-day-cell"];
                if (isWeekend) classes.push("salle-weekend");
                if (isToday) classes.push("salle-today");

                const weekdayLetter = SALLE_WEEKDAY_LETTERS[dow];

                if (dayBookings.length === 0) {
                    html += `<td class="${classes.join(" ")}" onclick="openSalleModalForDate('${dateStr}')" title="Libre le ${formatYmdDisplayFr(dateStr)} — Cliquer pour réserver">
                        <div class="salle-cell-top">
                            <span class="salle-weekday-letter">${weekdayLetter}</span>
                            <span class="salle-add-mini">+</span>
                        </div>
                    </td>`;
                } else {
                    const firstColor = getSalleColorForType(dayBookings[0].type_reservation);
                    const cellOnClick = dayBookings.length === 1
                        ? `editSalleReservation('${escapeSalleHtml(dayBookings[0].id)}')`
                        : `openSalleModalForDate('${dateStr}')`;

                    let pillsHtml = "";
                    dayBookings.forEach(b => {
                        const color = getSalleColorForType(b.type_reservation);
                        const textColor = getSalleContrastColor(color);
                        const isOption = b.statut === "Option / En attente";
                        const isCancelled = b.statut === "Annulée";
                        const label = escapeSalleHtml(b.titre || b.locataire || "Réservé");
                        const timeInfo = (b.heure_debut || b.heure_fin) ? ` (${b.heure_debut || ""} - ${b.heure_fin || ""})` : "";
                        const periodInfo = (b.date_fin && b.date_fin !== b.date_debut)
                            ? `Du ${formatYmdDisplayFr(b.date_debut)} au ${formatYmdDisplayFr(b.date_fin)}`
                            : `Le ${formatYmdDisplayFr(b.date_debut)}`;
                        const tip = escapeSalleHtml(`${b.titre || "Réservation"}${b.locataire ? " — " + b.locataire : ""} | ${periodInfo}${timeInfo} [${b.statut || "Confirmée"}]`);
                        const pillClasses = ["salle-booking-pill"];
                        if (isOption) pillClasses.push("salle-option-pill");
                        const styleExtra = isCancelled ? "opacity: 0.45; text-decoration: line-through;" : "";

                        pillsHtml += `<span class="${pillClasses.join(" ")}" style="background-color: ${color}; color: ${textColor}; ${styleExtra}" onclick="event.stopPropagation(); editSalleReservation('${escapeSalleHtml(b.id)}')" title="${tip}">${isOption ? "⏳ " : ""}${label}</span>`;
                    });

                    html += `<td class="${classes.join(" ")}" style="border-left: 3px solid ${firstColor};" onclick="${cellOnClick}">
                        <div class="salle-cell-top">
                            <span class="salle-weekday-letter">${weekdayLetter}</span>
                            <span class="salle-add-mini" onclick="event.stopPropagation(); openSalleModalForDate('${dateStr}')" title="Ajouter une réservation ce jour">+</span>
                        </div>
                        <div class="salle-cell-bookings">${pillsHtml}</div>
                    </td>`;
                }
            }
            html += `</tr>`;
        }
        html += `</tbody></table>`;
        calContainer.innerHTML = html;
    }

    // 4. Render chronological list of reservations for the selected year
    if (listBody) {
        if (filteredBookings.length === 0) {
            listBody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 24px;">Aucune réservation enregistrée pour ${year}.</td></tr>`;
        } else {
            const canWrite = hasWritePermission("salle");
            let rowsHtml = "";
            filteredBookings.forEach(r => {
                const color = getSalleColorForType(r.type_reservation);
                const dStart = r.date_debut;
                const dEnd = r.date_fin || r.date_debut;
                const [sy, sm, sd] = dStart.split("-").map(Number);
                const [ey, em, ed] = dEnd.split("-").map(Number);
                const daysCount = Math.max(1, Math.round((new Date(ey, em - 1, ed) - new Date(sy, sm - 1, sd)) / 86400000) + 1);
                const periodLabel = dEnd !== dStart
                    ? `${formatYmdDisplayFr(dStart)} &rarr; ${formatYmdDisplayFr(dEnd)}`
                    : formatYmdDisplayFr(dStart);
                const hoursLabel = (r.heure_debut || r.heure_fin)
                    ? `${escapeSalleHtml(r.heure_debut || "?")} - ${escapeSalleHtml(r.heure_fin || "?")}`
                    : `<span style="color: var(--text-muted);">Journée</span>`;

                let statutBadge = `<span class="badge badge-success">Confirmée</span>`;
                if (r.statut === "Option / En attente") {
                    statutBadge = `<span class="badge badge-warning">Option</span>`;
                } else if (r.statut === "Annulée") {
                    statutBadge = `<span class="badge badge-danger">Annulée</span>`;
                }

                const contactParts = [];
                if (r.locataire) contactParts.push(`<strong>${escapeSalleHtml(r.locataire)}</strong>`);
                if (r.telephone) contactParts.push(`<span style="font-size: 0.78rem; color: var(--text-muted);">${escapeSalleHtml(r.telephone)}</span>`);
                if (r.email) contactParts.push(`<span style="font-size: 0.78rem; color: var(--text-muted);">${escapeSalleHtml(r.email)}</span>`);

                const tarifVal = Number(r.tarif) || 0;
                const chauffageVal = getReservationChauffageAmount(r);
                const totalVal = tarifVal + chauffageVal;
                const cautionVal = Number(r.caution) || 0;
                const tarifHtml = `<strong>${tarifVal.toFixed(2)} €</strong>` +
                    (chauffageVal > 0 ? `<div style="font-size: 0.75rem; color: #d97706;">+ Chauffage : ${chauffageVal.toFixed(2)} €</div><div style="font-size: 0.78rem; font-weight: 600; color: var(--text-main);">Total : ${totalVal.toFixed(2)} €</div>` : "") +
                    (cautionVal > 0 ? `<div style="font-size: 0.75rem; color: var(--text-muted);">Caution: ${cautionVal.toFixed(2)} €</div>` : "");

                const actionsHtml = canWrite
                    ? `<div class="action-buttons">
                            <button type="button" class="btn btn-secondary btn-sm btn-icon-only" onclick="editSalleReservation('${escapeSalleHtml(r.id)}')" title="Modifier">
                                <i data-lucide="edit-2"></i>
                            </button>
                            <button type="button" class="btn btn-danger btn-sm btn-icon-only" onclick="deleteSalleReservation('${escapeSalleHtml(r.id)}')" title="Supprimer">
                                <i data-lucide="trash-2"></i>
                            </button>
                        </div>`
                    : `<button type="button" class="btn btn-secondary btn-sm" onclick="editSalleReservation('${escapeSalleHtml(r.id)}')">Voir</button>`;

                rowsHtml += `
                    <tr>
                        <td>
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <span style="width: 12px; height: 12px; border-radius: 3px; background: ${color}; flex-shrink: 0; display: inline-block;"></span>
                                <div>
                                    <div style="font-weight: 600;">${escapeSalleHtml(r.titre)}</div>
                                    ${r.commentaire ? `<div style="font-size: 0.75rem; color: var(--text-muted);">${escapeSalleHtml(r.commentaire)}</div>` : ""}
                                </div>
                            </div>
                        </td>
                        <td>
                            <div>${periodLabel}</div>
                            <span class="badge" style="background: rgba(79,70,229,0.1); color: var(--primary); font-size: 0.7rem;">${daysCount} jour${daysCount > 1 ? "s" : ""}</span>
                        </td>
                        <td>${hoursLabel}</td>
                        <td><div style="display: flex; flex-direction: column; gap: 2px;">${contactParts.join("") || '<span style="color: var(--text-muted);">—</span>'}</div></td>
                        <td>${escapeSalleHtml(getSalleTypeDisplayLabel(r.type_reservation))}</td>
                        <td>${statutBadge}</td>
                        <td>${tarifHtml}</td>
                        <td>${actionsHtml}</td>
                    </tr>
                `;
            });
            listBody.innerHTML = rowsHtml;
        }
    }

    safeCreateIcons();
}

function updateSalleTypeColorPreview(typeReservation) {
    const color = getSalleColorForType(typeReservation);
    const colorInput = document.getElementById("salle-couleur");
    if (colorInput) colorInput.value = color;
    const dot = document.getElementById("salle-type-color-dot");
    if (dot) dot.style.backgroundColor = color;
}

function onSalleTypeChange() {
    const typeVal = document.getElementById("salle-type")?.value || getSalleTypesList()[0]?.name || "Particulier / Famille";
    updateSalleTypeColorPreview(typeVal);
}

function syncSalleEndDateMin() {
    const startEl = document.getElementById("salle-date-debut");
    const endEl = document.getElementById("salle-date-fin");
    if (!startEl || !endEl || !startEl.value) return;
    endEl.min = startEl.value;
    if (!endEl.value || endEl.value < startEl.value) {
        endEl.value = startEl.value;
    }
}

function onSalleTarifOrPayChange() {
    const tarif = Math.max(0, Number(document.getElementById("salle-tarif")?.value) || 0);
    const chauffage = Math.max(0, Number(document.getElementById("salle-chauffage")?.value) || 0);
    const totalFacture = Math.round((tarif + chauffage) * 100) / 100;
    const statut = document.getElementById("salle-statut")?.value || "Confirmée";
    const moyen = document.getElementById("salle-moyen-payement")?.value || "Virement";

    const totalSummary = document.getElementById("salle-total-summary");
    if (totalSummary) {
        if (chauffage > 0) {
            totalSummary.innerHTML = `Total à payer : <strong>${totalFacture.toFixed(2)} €</strong><div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px;">Location ${tarif.toFixed(2)} € + Chauffage ${chauffage.toFixed(2)} € (Mairie)</div>`;
        } else {
            totalSummary.innerHTML = `Total à payer : <strong>${totalFacture.toFixed(2)} €</strong>`;
        }
    }

    const payRow = document.getElementById("salle-payment-row");
    const syncInfo = document.getElementById("salle-payment-sync-info");
    const chequeFields = document.getElementById("salle-cheque-fields");

    if (payRow) {
        payRow.style.display = totalFacture > 0 ? "block" : "none";
    }
    if (chequeFields) {
        chequeFields.style.display = (totalFacture > 0 && moyen === "Chèque") ? "flex" : "none";
    }
    if (syncInfo) {
        if (statut === "Annulée") {
            syncInfo.style.color = "var(--danger)";
            syncInfo.innerHTML = `<i data-lucide="alert-circle" style="width: 14px; height: 14px;"></i><span>Réservation annulée : aucune recette ne sera comptabilisée (la recette liée éventuelle sera supprimée).</span>`;
        } else if (chauffage > 0) {
            syncInfo.style.color = "var(--secondary)";
            syncInfo.innerHTML = `<i data-lucide="receipt" style="width: 14px; height: 14px;"></i><span>Une recette totale de <strong>${totalFacture.toFixed(2)} €</strong> sera créée dans Comptabilité (« Location Salle ») : Location ${tarif.toFixed(2)} € + Chauffage ${chauffage.toFixed(2)} €.</span>`;
        } else {
            syncInfo.style.color = "var(--secondary)";
            syncInfo.innerHTML = `<i data-lucide="receipt" style="width: 14px; height: 14px;"></i><span>Une recette sera automatiquement créée/mise à jour dans Comptabilité (« Location Salle »).</span>`;
        }
        safeCreateIcons();
    }
}

async function ensureLocationSalleCategory() {
    if (!Array.isArray(STATE.categories)) STATE.categories = [];
    let cat = STATE.categories.find(c =>
        c.type === "Recette" && c.libelle && c.libelle.trim().toLowerCase() === "location salle"
    );
    if (cat) return cat;

    cat = {
        id: "cat-location-salle",
        libelle: "Location Salle",
        type: "Recette"
    };
    STATE.categories.push(cat);
    if (isCloudDb()) {
        await db.collection("categories").doc(cat.id).set(cat);
    } else {
        saveState();
    }
    return cat;
}

function ensureDefaultChauffageSalleCategoryIfNeeded(catList, pushCloud = false) {
    if (!Array.isArray(catList)) return false;
    const exists = catList.some(c =>
        c && (c.id === "cat-chauffage-salle" || (c.type === "Dépense" && c.libelle && c.libelle.trim().toLowerCase() === "chauffage salle des fêtes"))
    );
    if (exists) {
        try { localStorage.setItem("foyer_cat_chauffage_salle_seeded", "1"); } catch (e) {}
        return false;
    }
    try {
        if (localStorage.getItem("foyer_cat_chauffage_salle_seeded") === "1") return false;
    } catch (e) {}

    const newCat = {
        id: "cat-chauffage-salle",
        libelle: "Chauffage Salle des Fêtes",
        type: "Dépense"
    };
    catList.push(newCat);
    try { localStorage.setItem("foyer_cat_chauffage_salle_seeded", "1"); } catch (e) {}
    if (pushCloud && isCloudDb()) {
        db.collection("categories").doc(newCat.id).set(newCat).catch(() => {});
    }
    return true;
}

async function ensureChauffageSalleCategory() {
    if (!Array.isArray(STATE.categories)) STATE.categories = [];
    let cat = STATE.categories.find(c =>
        c.type === "Dépense" && (c.id === "cat-chauffage-salle" || (c.libelle && c.libelle.trim().toLowerCase() === "chauffage salle des fêtes"))
    );
    if (cat) return cat;

    cat = {
        id: "cat-chauffage-salle",
        libelle: "Chauffage Salle des Fêtes",
        type: "Dépense"
    };
    STATE.categories.push(cat);
    try { localStorage.setItem("foyer_cat_chauffage_salle_seeded", "1"); } catch (e) {}
    if (isCloudDb()) {
        await db.collection("categories").doc(cat.id).set(cat);
    } else {
        saveState();
    }
    return cat;
}

function isLocationSalleTransaction(t, catName = "") {
    if (!t || t.type_flux !== "Recette") return false;
    const normalizedCat = String(catName || t.categorie_nom || "").trim().toLowerCase();
    return t.categorie_id === "cat-location-salle"
        || normalizedCat === "location salle"
        || String(t.id || "").startsWith("tx-salle-");
}

function isChauffageMairieExpense(t, catName = "") {
    if (!t || t.type_flux !== "Dépense") return false;
    const normalizedCat = String(catName || t.categorie_nom || "").trim().toLowerCase();
    return t.categorie_id === "cat-chauffage-salle"
        || normalizedCat === "chauffage salle des fêtes"
        || t.categorie_id === "cat-chauffage-mairie"
        || normalizedCat === "reversement chauffage mairie";
}

function getLinkedSalleHeatingForTransaction(t) {
    if (!t) return 0;
    const txAmount = Math.max(0, Number(t.montant) || 0);
    const linkedRes = (STATE.salleReservations || []).find(r =>
        r.transaction_id === t.id || ("tx-salle-" + r.id) === t.id
    );
    if (linkedRes) {
        const chauf = getReservationChauffageAmount(linkedRes);
        return Math.min(txAmount, Math.max(0, chauf));
    }
    const match = String(t.description || "").match(/Chauffage Mairie:\s*([\d.,]+)\s*€/i);
    if (match && match[1]) {
        const parsed = Number(match[1].replace(",", ".")) || 0;
        return Math.min(txAmount, Math.max(0, parsed));
    }
    return 0;
}

function buildSalleTransactionDescription(record) {
    const startFr = formatYmdDisplayFr(record.date_debut);
    const endFr = formatYmdDisplayFr(record.date_fin || record.date_debut);
    const datePart = (record.date_fin && record.date_fin !== record.date_debut)
        ? `Du ${startFr} au ${endFr}`
        : startFr;
    let timePart = "";
    if (record.heure_debut || record.heure_fin) {
        timePart = ` (${record.heure_debut || "?"} - ${record.heure_fin || "?"})`;
    }

    const tarifVal = Math.max(0, Number(record.tarif) || 0);
    const chauffageVal = Math.max(0, Number(record.chauffage) || 0);
    const totalVal = Math.round((tarifVal + chauffageVal) * 100) / 100;

    const details = [
        `Location Salle — ${record.titre} (${datePart}${timePart})`,
        `Type: ${getSalleTypeDisplayLabel(record.type_reservation)}`
    ];
    if (chauffageVal > 0) {
        details.push(`Location: ${tarifVal.toFixed(2)} € + Chauffage Mairie: ${chauffageVal.toFixed(2)} € (Total: ${totalVal.toFixed(2)} €)`);
    }
    if (record.locataire) details.push(`Locataire: ${record.locataire}`);
    if (record.telephone) details.push(`Tél: ${record.telephone}`);
    if (record.email) details.push(`Email: ${record.email}`);
    if (Number(record.caution) > 0) details.push(`Caution: ${Number(record.caution).toFixed(2)} €`);
    if (record.statut && record.statut !== "Confirmée") details.push(`Statut: ${record.statut}`);
    if (record.commentaire) details.push(`Remarques: ${record.commentaire}`);
    return details.join(" | ");
}

async function upsertSalleLinkedTransaction(record) {
    const cat = await ensureLocationSalleCategory();
    const txId = record.transaction_id || ("tx-salle-" + record.id);
    if (!Array.isArray(STATE.transactions)) STATE.transactions = [];
    const existingTx = STATE.transactions.find(t => t.id === txId);

    const tarifVal = Math.max(0, Number(record.tarif) || 0);
    const chauffageVal = Math.max(0, Number(record.chauffage) || 0);
    const montant = Math.round((tarifVal + chauffageVal) * 100) / 100;
    const isPaid = !!record.paye;
    const isRapproche = !!(existingTx && existingTx.rapproche);
    const moyen = record.moyen_payement || "Virement";
    const moyenInfo = record.moyen_payement_info || "";

    const txObj = {
        id: txId,
        type_flux: "Recette",
        date_transaction: record.date_debut,
        categorie_id: cat.id,
        categorie_nom: cat.libelle,
        description: buildSalleTransactionDescription(record),
        montant,
        quantite: 1,
        prix: montant,
        prix_unitaire: montant,
        moyen_payement: moyen,
        paye: isPaid,
        num_cheque: moyen === "Chèque" ? (record.num_cheque || "") : "",
        cheque_encaisse: moyen === "Chèque" ? !!record.cheque_encaisse : false,
        date_encaissement: existingTx?.date_encaissement || "",
        adherent_id: "",
        manifestation_id: "",
        investissement_id: "",
        produit_id: "",
        equipement_id: "",
        shared_equipment_id: "",
        num_recu: moyenInfo,
        moyen_payement_info: moyenInfo,
        facture_client_nom: record.locataire || "",
        facture_numero: existingTx?.facture_numero || "",
        reallocated: !!(existingTx && existingTx.reallocated),
        rapproche: isRapproche,
        statut: isRapproche ? "Rapproché" : (isPaid ? "Payé" : "En attente"),
        exercice: typeof getPeriodForDate === "function" ? getPeriodForDate(record.date_debut) : STATE.currentPeriod,
        created_at: existingTx?.created_at || record.created_at || new Date().toISOString()
    };

    if (isCloudDb()) {
        await db.collection("transactions").doc(txId).set(txObj);
    }

    const txIdx = STATE.transactions.findIndex(t => t.id === txId);
    if (txIdx >= 0) STATE.transactions[txIdx] = txObj;
    else STATE.transactions.push(txObj);

    return txId;
}

async function deleteSalleLinkedTransaction(txId) {
    if (!txId) return;
    if (isCloudDb()) {
        await db.collection("transactions").doc(txId).delete();
    }
    if (Array.isArray(STATE.transactions)) {
        STATE.transactions = STATE.transactions.filter(t => t.id !== txId);
    }
}

async function clearTransactionLinkFromSalle(txId) {
    if (!txId || !Array.isArray(STATE.salleReservations)) return;
    const linkedRes = STATE.salleReservations.find(r => r.transaction_id === txId || ("tx-salle-" + r.id) === txId);
    if (!linkedRes || !linkedRes.transaction_id) return;

    linkedRes.transaction_id = "";
    try {
        if (dbMode === "supabase" && window.supabaseClient && salleStorageMode === "table") {
            await window.supabaseClient.from("salle_reservations").update({ transaction_id: null }).eq("id", linkedRes.id);
        } else if (dbMode === "supabase" && salleStorageMode === "settings_fallback") {
            await db.collection("settings").doc("salle_reservations").set({ items: STATE.salleReservations });
        } else if (isCloudDb()) {
            await db.collection("salleReservations").doc(linkedRes.id).update({ transaction_id: "" });
        }
    } catch (err) {
        console.warn("Impossible de détacher transaction_id sur la réservation salle:", err);
    }
}

function openSalleModalForDate(dateStr = null) {
    if (!hasWritePermission("salle")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const form = document.getElementById("form-salle");
    if (form) form.reset();

    const now = new Date();
    const maxDay = new Date(salleActiveYear, now.getMonth() + 1, 0).getDate();
    const defaultDate = dateStr || formatYmdParts(salleActiveYear, now.getMonth(), Math.min(now.getDate(), maxDay));
    const defaultTypeName = getSalleTypesList()[0]?.name || "Particulier / Famille";
    const chaufCfg = getSalleChauffageConfig();
    populateSalleTypeDropdowns();
    populateSalleTarifPresetsDropdown("");
    document.getElementById("salle-res-id").value = "";
    document.getElementById("modal-salle-title").innerText = "Nouvelle Réservation — Salle des Fêtes";
    document.getElementById("salle-date-debut").value = defaultDate;
    document.getElementById("salle-date-fin").value = defaultDate;
    document.getElementById("salle-date-fin").min = defaultDate;
    document.getElementById("salle-type").value = defaultTypeName;
    document.getElementById("salle-statut").value = "Confirmée";
    document.getElementById("salle-chauffage").value = chaufCfg.defaultAmount > 0 ? chaufCfg.defaultAmount : "";
    const debIdxEl = document.getElementById("salle-chauffage-index-debut");
    const finIdxEl = document.getElementById("salle-chauffage-index-fin");
    const prevIdxEl = document.getElementById("salle-chauffage-conso-preview");
    if (debIdxEl) debIdxEl.value = "";
    if (finIdxEl) finIdxEl.value = "";
    if (prevIdxEl) prevIdxEl.textContent = "—";
    updateSalleChauffageReleveHelper();
    document.getElementById("salle-moyen-payement").value = "Virement";
    document.getElementById("salle-moyen-info").value = "";
    document.getElementById("salle-num-cheque").value = "";
    document.getElementById("salle-cheque-encaisse").checked = false;
    document.getElementById("salle-paye").checked = false;

    const deleteBtn = document.getElementById("btn-delete-salle");
    if (deleteBtn) deleteBtn.style.display = "none";

    updateSalleTypeColorPreview(defaultTypeName);
    onSalleTarifOrPayChange();

    openModal("modal-salle");
    safeCreateIcons();
}

function editSalleReservation(id) {
    const r = (STATE.salleReservations || []).find(item => item.id === id);
    if (!r) return;

    document.getElementById("salle-res-id").value = r.id;
    document.getElementById("modal-salle-title").innerText = `Réservation — ${r.titre || "Salle des Fêtes"}`;
    document.getElementById("salle-date-debut").value = r.date_debut || "";
    document.getElementById("salle-date-fin").value = r.date_fin || r.date_debut || "";
    document.getElementById("salle-date-fin").min = r.date_debut || "";
    document.getElementById("salle-heure-debut").value = r.heure_debut || "";
    document.getElementById("salle-heure-fin").value = r.heure_fin || "";
    document.getElementById("salle-titre").value = r.titre || "";
    document.getElementById("salle-locataire").value = r.locataire || "";
    document.getElementById("salle-telephone").value = r.telephone || "";
    document.getElementById("salle-email").value = r.email || "";
    populateSalleTypeDropdowns();
    const resolvedType = resolveSalleTypeConfig(r.type_reservation);
    const typeSelectVal = resolvedType ? resolvedType.name : (r.type_reservation || getSalleTypesList()[0]?.name || "");
    const typeSelectEl = document.getElementById("salle-type");
    if (typeSelectEl && typeSelectVal && !Array.from(typeSelectEl.options).some(o => o.value === typeSelectVal)) {
        const extraOpt = document.createElement("option");
        extraOpt.value = typeSelectVal;
        extraOpt.textContent = typeSelectVal;
        typeSelectEl.appendChild(extraOpt);
    }
    if (typeSelectEl) typeSelectEl.value = typeSelectVal;
    document.getElementById("salle-statut").value = r.statut || "Confirmée";
    document.getElementById("salle-tarif").value = r.tarif ? Number(r.tarif) : "";
    const editChaufVal = getReservationChauffageAmount(r);
    const chaufInputEl = document.getElementById("salle-chauffage");
    if (chaufInputEl) chaufInputEl.value = editChaufVal > 0 ? editChaufVal : "";
    const debIdxEl = document.getElementById("salle-chauffage-index-debut");
    const finIdxEl = document.getElementById("salle-chauffage-index-fin");
    const prevIdxEl = document.getElementById("salle-chauffage-conso-preview");
    if (debIdxEl) debIdxEl.value = "";
    if (finIdxEl) finIdxEl.value = "";
    if (prevIdxEl) prevIdxEl.textContent = "—";
    updateSalleChauffageReleveHelper();
    document.getElementById("salle-caution").value = r.caution ? Number(r.caution) : "";
    populateSalleTarifPresetsDropdown();
    syncSalleTarifPresetFromAmount();
    document.getElementById("salle-commentaire").value = r.commentaire || "";

    const linkedTx = r.transaction_id ? (STATE.transactions || []).find(t => t.id === r.transaction_id) : null;
    document.getElementById("salle-moyen-payement").value = r.moyen_payement || linkedTx?.moyen_payement || "Virement";
    document.getElementById("salle-moyen-info").value = r.moyen_payement_info || linkedTx?.moyen_payement_info || linkedTx?.num_recu || "";
    document.getElementById("salle-num-cheque").value = r.num_cheque || linkedTx?.num_cheque || "";
    document.getElementById("salle-cheque-encaisse").checked = r.cheque_encaisse !== undefined ? !!r.cheque_encaisse : !!(linkedTx && linkedTx.cheque_encaisse);
    document.getElementById("salle-paye").checked = r.paye !== undefined ? !!r.paye : !!(linkedTx && linkedTx.paye);

    updateSalleTypeColorPreview(typeSelectVal);
    onSalleTarifOrPayChange();

    const deleteBtn = document.getElementById("btn-delete-salle");
    if (deleteBtn) {
        deleteBtn.style.display = hasWritePermission("salle") ? "inline-flex" : "none";
    }

    openModal("modal-salle");
    safeCreateIcons();
}

async function saveSalleReservation(e) {
    e.preventDefault();
    if (!hasWritePermission("salle")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }

    const existingId = document.getElementById("salle-res-id").value.trim();
    const date_debut = document.getElementById("salle-date-debut").value;
    const date_fin = document.getElementById("salle-date-fin").value || date_debut;
    const titre = document.getElementById("salle-titre").value.trim();

    if (!date_debut || !titre) {
        alert("Veuillez renseigner la date de début et l'objet de la réservation.");
        return;
    }
    if (date_fin < date_debut) {
        alert("La date de fin ne peut pas être antérieure à la date de début.");
        return;
    }

    const existingObj = existingId ? (STATE.salleReservations || []).find(r => r.id === existingId) : null;
    const id = existingId || ("salle-" + Date.now() + "-" + Math.random().toString(36).substr(2, 5));
    const tarif = Math.max(0, Number(document.getElementById("salle-tarif").value) || 0);
    const chauffage = Math.max(0, Math.round((Number(document.getElementById("salle-chauffage")?.value) || 0) * 100) / 100);
    const totalFacture = Math.round((tarif + chauffage) * 100) / 100;
    const statut = document.getElementById("salle-statut").value || "Confirmée";
    const hasFee = totalFacture > 0;
    const moyenPayement = hasFee ? (document.getElementById("salle-moyen-payement")?.value || "Virement") : "Virement";

    const record = {
        id,
        date_debut,
        date_fin,
        heure_debut: document.getElementById("salle-heure-debut").value.trim(),
        heure_fin: document.getElementById("salle-heure-fin").value.trim(),
        titre,
        locataire: document.getElementById("salle-locataire").value.trim(),
        telephone: document.getElementById("salle-telephone").value.trim(),
        email: document.getElementById("salle-email").value.trim(),
        type_reservation: document.getElementById("salle-type").value || getSalleTypesList()[0]?.name || "Particulier / Famille",
        statut,
        couleur: getSalleColorForType(document.getElementById("salle-type").value || getSalleTypesList()[0]?.name || "Particulier / Famille"),
        tarif,
        chauffage,
        caution: Number(document.getElementById("salle-caution").value) || 0,
        commentaire: document.getElementById("salle-commentaire").value.trim(),
        transaction_id: existingObj?.transaction_id || "",
        moyen_payement: moyenPayement,
        paye: hasFee ? !!document.getElementById("salle-paye")?.checked : false,
        num_cheque: (hasFee && moyenPayement === "Chèque") ? (document.getElementById("salle-num-cheque")?.value.trim() || "") : "",
        cheque_encaisse: (hasFee && moyenPayement === "Chèque") ? !!document.getElementById("salle-cheque-encaisse")?.checked : false,
        moyen_payement_info: hasFee ? (document.getElementById("salle-moyen-info")?.value.trim() || "") : "",
        created_at: existingObj?.created_at || new Date().toISOString()
    };

    try {
        const candidateTxId = record.transaction_id || ("tx-salle-" + id);
        const hasLinkedTx = !!record.transaction_id || (STATE.transactions || []).some(t => t.id === candidateTxId);

        if (totalFacture > 0 && record.statut !== "Annulée") {
            record.transaction_id = await upsertSalleLinkedTransaction(record);
        } else if (hasLinkedTx) {
            await deleteSalleLinkedTransaction(candidateTxId);
            record.transaction_id = "";
        }

        await saveSalleChauffageFallbackEntry(id, record.chauffage, true);

        if (dbMode === "supabase" && window.supabaseClient) {
            if (salleStorageMode === "table") {
                const payload = sanitizeForPostgres("salle_reservations", record);
                const { error } = await window.supabaseClient.from("salle_reservations").upsert(payload);
                if (error) {
                    if (isMissingSalleColumnError(error, "chauffage")) {
                        const { chauffage: _omit, ...payloadNoChauf } = payload;
                        const { error: retryErr } = await window.supabaseClient.from("salle_reservations").upsert(payloadNoChauf);
                        if (retryErr) {
                            if (isMissingSalleTableError(retryErr)) {
                                salleStorageMode = "settings_fallback";
                                updateSalleSupabaseNotice();
                            } else {
                                throw retryErr;
                            }
                        }
                    } else if (isMissingSalleTableError(error)) {
                        salleStorageMode = "settings_fallback";
                        updateSalleSupabaseNotice();
                    } else {
                        throw error;
                    }
                }
            }
            if (salleStorageMode === "settings_fallback") {
                const nextList = [...(STATE.salleReservations || [])];
                const idx = nextList.findIndex(r => r.id === id);
                if (idx >= 0) nextList[idx] = record;
                else nextList.push(record);
                await db.collection("settings").doc("salle_reservations").set({ items: nextList });
            }
        } else if (isCloudDb()) {
            await db.collection("salleReservations").doc(id).set(record);
        }

        if (!Array.isArray(STATE.salleReservations)) STATE.salleReservations = [];
        const idx = STATE.salleReservations.findIndex(r => r.id === id);
        if (idx >= 0) STATE.salleReservations[idx] = record;
        else STATE.salleReservations.push(record);

        saveState();
        closeModal("modal-salle");
        refreshAllViews();
    } catch (err) {
        console.error("Erreur sauvegarde réservation salle:", err);
        alert("Erreur lors de l'enregistrement de la réservation : " + (err.message || err));
    }
}

async function deleteSalleReservation(id) {
    if (!hasWritePermission("salle")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (!id || !confirm("Voulez-vous vraiment supprimer cette réservation de la Salle des Fêtes ?")) return;

    try {
        const existingRes = (STATE.salleReservations || []).find(r => r.id === id);
        const linkedTxId = existingRes?.transaction_id || ((STATE.transactions || []).some(t => t.id === "tx-salle-" + id) ? ("tx-salle-" + id) : "");
        if (linkedTxId) {
            await deleteSalleLinkedTransaction(linkedTxId);
        }

        const nextList = (STATE.salleReservations || []).filter(r => r.id !== id);
        if (dbMode === "supabase" && window.supabaseClient) {
            if (salleStorageMode === "table") {
                const { error } = await window.supabaseClient.from("salle_reservations").delete().eq("id", id);
                if (error) {
                    if (isMissingSalleTableError(error)) {
                        salleStorageMode = "settings_fallback";
                        updateSalleSupabaseNotice();
                    } else {
                        throw error;
                    }
                }
            }
            if (salleStorageMode === "settings_fallback") {
                await db.collection("settings").doc("salle_reservations").set({ items: nextList });
            }
        } else if (isCloudDb()) {
            await db.collection("salleReservations").doc(id).delete();
        }

        await saveSalleChauffageFallbackEntry(id, 0, true);
        STATE.salleReservations = nextList;
        saveState();
        closeModal("modal-salle");
        refreshAllViews();
    } catch (err) {
        console.error("Erreur suppression réservation salle:", err);
        alert("Erreur lors de la suppression : " + (err.message || err));
    }
}

function deleteSalleReservationFromModal() {
    const id = document.getElementById("salle-res-id")?.value;
    if (id) deleteSalleReservation(id);
}

// ============================================================================
// --- 7. COMPTABILITE (TRANSACTIONS & INVOICING) ---
// ============================================================================
function renderTransactionsList() {
    renderGeneralExpensesList();
    renderGeneralReceiptsList();
}

function renderGeneralExpensesList() {
    const listBody = document.getElementById("depenses-table-body");
    if (!listBody) return;
    listBody.innerHTML = "";

    const searchInput = document.getElementById("search-depenses");
    const searchVal = searchInput ? searchInput.value.toLowerCase() : "";
    
    const catSelect = document.getElementById("filter-depenses-cat");
    const filterCat = catSelect ? catSelect.value : "all";

    const filtered = STATE.transactions.filter(t => {
        const matchesType = t.type_flux === "Dépense";
        const matchesPeriod = isDateInPeriod(t.date_transaction, STATE.currentPeriod);
        const matchesSearch = t.description.toLowerCase().includes(searchVal);
        const matchesCat = filterCat === "all" || t.categorie_id === filterCat;
        
        return matchesType && matchesPeriod && matchesSearch && matchesCat;
    });

    // Sort
    const sortField = SORTS.depenses.field;
    const sortDirection = SORTS.depenses.direction === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
        let valA, valB;
        if (sortField === 'date_transaction') {
            valA = new Date(a.date_transaction);
            valB = new Date(b.date_transaction);
        } else if (sortField === 'montant' || sortField === 'quantite' || sortField === 'prix') {
            valA = Number(a[sortField]) || 0;
            valB = Number(b[sortField]) || 0;
        } else if (sortField === 'categorie_id') {
            const catA = STATE.categories.find(c => c.id === a.categorie_id);
            const catB = STATE.categories.find(c => c.id === b.categorie_id);
            valA = catA ? catA.libelle.toLowerCase() : "";
            valB = catB ? catB.libelle.toLowerCase() : "";
        } else {
            valA = (a[sortField] || "").toString().toLowerCase();
            valB = (b[sortField] || "").toString().toLowerCase();
        }
        
        if (valA < valB) return -1 * sortDirection;
        if (valA > valB) return 1 * sortDirection;
        return 0;
    });

    let expRowsHtml = '';
    filtered.forEach(t => {
        const dateStr = formatDateFrench(new Date(t.date_transaction));
        const cat = STATE.categories.find(c => c.id === t.categorie_id);
        const catLabel = cat ? cat.libelle : "Inconnue";
        
        const payeBadgeClass = t.paye ? "badge-success" : "badge-warning";
        const payeLabel = t.paye ? "Réglé" : "En attente";

        let targetManifId = t.manifestation_id;
        if (!targetManifId) {
            const linkedExp = (STATE.feteRuraleExpenses || []).find(e => e.transaction_id === t.id || e.reserve_transaction_id === t.id);
            if (linkedExp && linkedExp.manifestation_id) {
                targetManifId = linkedExp.manifestation_id;
            }
        }

        const isReallocated = !!targetManifId;

        let manifBadge = "";
        if (isReallocated) {
            const m = (STATE.manifestations || []).find(man => man.id === targetManifId);
            const mName = m ? m.nom : "Manifestation";
            manifBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #059669; border: 1px solid rgba(16, 185, 129, 0.3); margin-left: 6px; font-size: 0.75rem; font-weight: 600;" title="Dépense liée à la manifestation : déduit des dépenses générales">🎪 ${mName} (Déduit)</span>`;
        }

        let eqBadge = "";
        if (t.equipement_id) {
            const eq = (STATE.sharedEquipments || []).find(e => e.id === t.equipement_id);
            if (eq) {
                eqBadge = `<span class="badge" style="background: rgba(139, 92, 246, 0.15); color: #8b5cf6; border: 1px solid rgba(139, 92, 246, 0.3); margin-left: 6px; font-size: 0.75rem; font-weight: 600;"><i data-lucide="tent" style="width: 10px; height: 10px; vertical-align: middle; margin-right: 2px;"></i> ${eq.nom}</span>`;
            }
        }

        let chequeBadge = "";
        if (t.moyen_payement === "Chèque" || t.num_cheque) {
            const numStr = t.num_cheque ? ` n° ${t.num_cheque}` : "";
            const isEnc = !!t.cheque_encaisse;
            const badgeBg = isEnc ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)";
            const badgeColor = isEnc ? "#10b981" : "#d97706";
            const badgeBorder = isEnc ? "rgba(16, 185, 129, 0.3)" : "rgba(245, 158, 11, 0.3)";
            const iconName = isEnc ? "check-square" : "square";
            const statusText = isEnc ? "Encaissé" : "Non encaissé";

            chequeBadge = `<span class="badge" style="background: ${badgeBg}; color: ${badgeColor}; border: 1px solid ${badgeBorder}; margin-left: 6px; font-size: 0.75rem; font-weight: 600; cursor: pointer;" onclick="toggleChequeEncaisse('${t.id}', event)" title="Chèque : Cliquer pour basculer l'état d'encaissement">💳 Chèque${numStr} • <i data-lucide="${iconName}" style="width: 11px; height: 11px; vertical-align: middle; margin-right: 2px;"></i> ${statusText}</span>`;
        }

        let moyenInfoBadge = "";
        const info = t.moyen_payement_info || t.num_recu || "";
        if (info) {
            moyenInfoBadge = `<span class="badge" style="background: rgba(100, 116, 139, 0.12); color: var(--text-muted); border: 1px solid rgba(100, 116, 139, 0.25); margin-left: 6px; font-size: 0.75rem; font-weight: 500;" title="Info paiement : ${info.replace(/"/g, '&quot;')}"><i data-lucide="info" style="width: 10px; height: 10px; vertical-align: middle; margin-right: 2px;"></i> ${info}</span>`;
        }

        let reserveBadge = "";
        if (t.moyen_payement === "Réserve" && !targetManifId) {
            reserveBadge = `<span class="badge" style="background: rgba(99, 102, 241, 0.15); color: var(--primary); border: 1px solid rgba(99, 102, 241, 0.3); margin-left: 6px; font-size: 0.75rem; font-weight: 600;">📦 Réserve (Déduit)</span>`;
        }

        const isNegative = Number(t.montant) < 0 || isReallocated;
        const amountStyle = isNegative ? "color: #059669;" : "color: var(--danger);";
        const amountVal = Math.abs(Number(t.montant));
        const amountStr = isNegative ? `-${amountVal.toFixed(2)} €` : `${amountVal.toFixed(2)} €`;

        const cleanDesc = (t.description || "").replace(/^\[Déduction Réserve\]\s*/i, "").trim();

        let rapBadge = "";
        if (isTransactionRapproche(t)) {
            rapBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.35); font-size: 0.75rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 3px;" onclick="toggleTransactionRapproche('${t.id}', event)" title="Transaction rapprochée avec la banque (Cliquer pour basculer)"><i data-lucide="check" style="width: 12px; height: 12px; stroke-width: 3;"></i> Rapproché</span>`;
        }

        expRowsHtml += `
            <tr>
                <td>${dateStr}</td>
                <td>${catLabel}</td>
                <td style="font-weight: 500;">${cleanDesc}${manifBadge}${eqBadge}${chequeBadge}${moyenInfoBadge}${reserveBadge}</td>
                <td style="font-weight: 600; text-align: right; ${amountStyle}">${amountStr}</td>
                <td>
                    <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                        <span class="badge ${payeBadgeClass}" style="cursor: pointer;" onclick="toggleTransactionPaid('${t.id}')" title="Changer statut de paiement">
                            ${payeLabel}
                        </span>
                        ${rapBadge}
                    </div>
                </td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-icon-only" onclick="generateInvoiceFromTransaction('${t.id}')" title="Générer Facture">
                            <i data-lucide="file-text" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" onclick="editTransaction('${t.id}')" title="Modifier">
                            <i data-lucide="edit-3" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" style="color: var(--danger);" onclick="deleteTransaction('${t.id}')" title="Supprimer">
                            <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });
    listBody.innerHTML = expRowsHtml;
    
    safeCreateIcons();
    updateSortIndicators('depenses');
}

function renderGeneralReceiptsList() {
    const listBody = document.getElementById("recettes-table-body");
    if (!listBody) return;
    listBody.innerHTML = "";

    const searchInput = document.getElementById("search-recettes");
    const searchVal = searchInput ? searchInput.value.toLowerCase() : "";
    
    const catSelect = document.getElementById("filter-recettes-cat");
    const filterCat = catSelect ? catSelect.value : "all";

    const filtered = STATE.transactions.filter(t => {
        const matchesType = t.type_flux === "Recette";
        const matchesPeriod = isDateInPeriod(t.date_transaction, STATE.currentPeriod);
        const matchesSearch = t.description.toLowerCase().includes(searchVal);
        const matchesCat = filterCat === "all" || t.categorie_id === filterCat;
        
        return matchesType && matchesPeriod && matchesSearch && matchesCat;
    });

    // Sort
    const sortField = SORTS.recettes.field;
    const sortDirection = SORTS.recettes.direction === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
        let valA, valB;
        if (sortField === 'date_transaction') {
            valA = new Date(a.date_transaction);
            valB = new Date(b.date_transaction);
        } else if (sortField === 'montant' || sortField === 'quantite' || sortField === 'prix') {
            valA = Number(a[sortField]) || 0;
            valB = Number(b[sortField]) || 0;
        } else if (sortField === 'categorie_id') {
            const catA = STATE.categories.find(c => c.id === a.categorie_id);
            const catB = STATE.categories.find(c => c.id === b.categorie_id);
            valA = catA ? catA.libelle.toLowerCase() : "";
            valB = catB ? catB.libelle.toLowerCase() : "";
        } else {
            valA = (a[sortField] || "").toString().toLowerCase();
            valB = (b[sortField] || "").toString().toLowerCase();
        }
        
        if (valA < valB) return -1 * sortDirection;
        if (valA > valB) return 1 * sortDirection;
        return 0;
    });

    if (filtered.length === 0) {
        listBody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 32px;">Aucune recette générale enregistrée</td></tr>`;
        return;
    }

    let recRowsHtml = '';
    filtered.forEach(t => {
        const dateStr = formatDateFrench(new Date(t.date_transaction));
        const cat = STATE.categories.find(c => c.id === t.categorie_id);
        const catLabel = cat ? cat.libelle : "Inconnue";
        
        const payeBadgeClass = t.paye ? "badge-success" : "badge-warning";
        const payeLabel = t.paye ? "Réglé" : "En attente";
        
        let manifBadge = "";
        if (t.manifestation_id) {
            const m = (STATE.manifestations || []).find(man => man.id === t.manifestation_id);
            const mName = m ? m.nom : "Manifestation";
            manifBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #059669; border: 1px solid rgba(16, 185, 129, 0.3); margin-left: 6px; font-size: 0.75rem; font-weight: 600;">🎪 ${mName}</span>`;
        }

        let eqBadge = "";
        if (t.equipement_id) {
            const eq = (STATE.sharedEquipments || []).find(e => e.id === t.equipement_id);
            if (eq) {
                eqBadge = `<span class="badge" style="background: rgba(139, 92, 246, 0.15); color: #8b5cf6; border: 1px solid rgba(139, 92, 246, 0.3); margin-left: 6px; font-size: 0.75rem; font-weight: 600;"><i data-lucide="tent" style="width: 10px; height: 10px; vertical-align: middle; margin-right: 2px;"></i> ${eq.nom}</span>`;
            }
        }

        let chequeBadge = "";
        if (t.moyen_payement === "Chèque" || t.num_cheque) {
            const numStr = t.num_cheque ? ` n° ${t.num_cheque}` : "";
            const isEnc = !!t.cheque_encaisse;
            const badgeBg = isEnc ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)";
            const badgeColor = isEnc ? "#10b981" : "#d97706";
            const badgeBorder = isEnc ? "rgba(16, 185, 129, 0.3)" : "rgba(245, 158, 11, 0.3)";
            const iconName = isEnc ? "check-square" : "square";
            const statusText = isEnc ? "Encaissé" : "Non encaissé";

            chequeBadge = `<span class="badge" style="background: ${badgeBg}; color: ${badgeColor}; border: 1px solid ${badgeBorder}; margin-left: 6px; font-size: 0.75rem; font-weight: 600; cursor: pointer;" onclick="toggleChequeEncaisse('${t.id}', event)" title="Chèque : Cliquer pour basculer l'état d'encaissement">💳 Chèque${numStr} • <i data-lucide="${iconName}" style="width: 11px; height: 11px; vertical-align: middle; margin-right: 2px;"></i> ${statusText}</span>`;
        }

        let moyenInfoBadge = "";
        const info = t.moyen_payement_info || t.num_recu || "";
        if (info) {
            moyenInfoBadge = `<span class="badge" style="background: rgba(100, 116, 139, 0.12); color: var(--text-muted); border: 1px solid rgba(100, 116, 139, 0.25); margin-left: 6px; font-size: 0.75rem; font-weight: 500;" title="Info paiement : ${info.replace(/"/g, '&quot;')}"><i data-lucide="info" style="width: 10px; height: 10px; vertical-align: middle; margin-right: 2px;"></i> ${info}</span>`;
        }

        let rapBadge = "";
        if (isTransactionRapproche(t)) {
            rapBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.35); font-size: 0.75rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 3px;" onclick="toggleTransactionRapproche('${t.id}', event)" title="Transaction rapprochée avec la banque (Cliquer pour basculer)"><i data-lucide="check" style="width: 12px; height: 12px; stroke-width: 3;"></i> Rapproché</span>`;
        }

        recRowsHtml += `
            <tr>
                <td>${dateStr}</td>
                <td>${catLabel}</td>
                <td style="font-weight: 500;">${t.description}${manifBadge}${eqBadge}${chequeBadge}${moyenInfoBadge}</td>
                <td style="font-weight: 600; text-align: right; color: var(--secondary);">${Number(t.montant).toFixed(2)} €</td>
                <td>
                    <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                        <span class="badge ${payeBadgeClass}" style="cursor: pointer;" onclick="toggleTransactionPaid('${t.id}')" title="Changer statut de paiement">
                            ${payeLabel}
                        </span>
                        ${rapBadge}
                    </div>
                </td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-icon-only" onclick="generateInvoiceFromTransaction('${t.id}')" title="Générer Facture">
                            <i data-lucide="file-text" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" onclick="editTransaction('${t.id}')" title="Modifier">
                            <i data-lucide="edit-3" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" style="color: var(--danger);" onclick="deleteTransaction('${t.id}')" title="Supprimer">
                            <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });
    listBody.innerHTML = recRowsHtml;
    
    safeCreateIcons();
    updateSortIndicators('recettes');
}

function calcTransactionMontant() {
    const qteEl = document.getElementById("transaction-quantite");
    const qteVal = qteEl ? qteEl.value : "";
    const qte = (qteVal !== "" && !isNaN(Number(qteVal))) ? Number(qteVal) : 1;
    const prix = Number(document.getElementById("transaction-prix").value) || 0;
    document.getElementById("transaction-montant").value = (qte * prix).toFixed(2);
}

function saveTransaction(e) {
    e.preventDefault();
    if (!hasWritePermission("comptabilite")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("transaction-id").value;
    const type_flux = document.getElementById("transaction-flux").value || "Dépense";
    const date_transaction = document.getElementById("transaction-date").value || formatDate(new Date());
    let categorie_id = document.getElementById("transaction-categorie").value;
    if (!categorie_id) {
        const defaultCat = STATE.categories.find(c => c.type === (type_flux === "Recette" ? "Recette" : "Dépense"));
        categorie_id = defaultCat ? defaultCat.id : "cat-8";
    }
    const moyen_payement = document.getElementById("transaction-moyen").value || "Espèces";
    let prix = Number(document.getElementById("transaction-prix").value) || 0;
    const qteVal = document.getElementById("transaction-quantite").value;
    const quantite = (qteVal !== "" && !isNaN(Number(qteVal))) ? Number(qteVal) : 1;
    const montantInputVal = document.getElementById("transaction-montant").value;
    let montant = (montantInputVal !== "" && !isNaN(Number(montantInputVal))) ? Number(montantInputVal) : Number((prix * quantite).toFixed(2));
    const paye = document.getElementById("transaction-paye").checked;
    const descVal = document.getElementById("transaction-desc").value.trim();
    const description = (descVal || (type_flux === "Recette" ? "Recette diverse" : "Dépense diverse")).replace(/^\[Déduction Réserve\]\s*/i, "").trim();
    
    const adherent_id = document.getElementById("transaction-adherent").value || "";
    const manifestation_id = document.getElementById("transaction-manifestation").value || "";
    const investissement_id = document.getElementById("transaction-investissement").value || "";
    const produit_id = document.getElementById("transaction-produit").value || "";
    const equipement_id = document.getElementById("transaction-equipement") ? document.getElementById("transaction-equipement").value : "";

    const num_cheque = document.getElementById("transaction-num-cheque") ? document.getElementById("transaction-num-cheque").value.trim() : "";
    const cheque_encaisse = document.getElementById("transaction-cheque-encaisse") ? document.getElementById("transaction-cheque-encaisse").checked : false;
    const moyen_payement_info = document.getElementById("transaction-moyen-info") ? document.getElementById("transaction-moyen-info").value.trim() : "";
    const isRapproche = document.getElementById("transaction-rapproche") ? document.getElementById("transaction-rapproche").checked : false;

    // Si dépense imputée à une manifestation, comptabilisée en négatif (déduction des dépenses générales)
    if (type_flux === "Dépense" && manifestation_id) {
        montant = -Math.abs(montant);
        prix = -Math.abs(prix);
    } else {
        montant = Math.abs(montant);
        prix = Math.abs(prix);
    }

    const data = {
        type_flux, date_transaction, categorie_id, moyen_payement,
        prix, quantite, montant, paye, description,
        adherent_id, manifestation_id, investissement_id, produit_id, equipement_id,
        num_cheque, cheque_encaisse,
        moyen_payement_info, num_recu: moyen_payement_info,
        rapproche: isRapproche,
        statut: isRapproche ? "Rapproché" : (paye ? "Payé" : "En attente")
    };

    const syncLinkedFeteExpense = (txId) => {
        if (type_flux === "Dépense" && manifestation_id) {
            const existingExp = (STATE.feteRuraleExpenses || []).find(x => x.transaction_id === txId || x.reserve_transaction_id === txId);
            const expId = existingExp ? existingExp.id : ("exp-" + txId);
            const rawComment = existingExp ? (existingExp.commentaire || "") : "";
            const cleanComment = unpackCommentAndPaymentInfo(rawComment).comment;
            const expObj = {
                id: expId,
                description: description,
                date: date_transaction,
                montant: Math.abs(montant),
                paye: paye,
                rapproche: isRapproche,
                statut: isRapproche ? "Rapproché" : (paye ? "Payé" : "À payer"),
                moyen_payement: (moyen_payement === "Réserve" ? "Réserve" : (existingExp ? (existingExp.moyen_payement || "Réserve") : "Réserve")),
                paye_a: existingExp ? (existingExp.paye_a || "Comptabilité générale") : "Comptabilité générale",
                categorie: categorie_id,
                commentaire: packCommentWithPaymentInfo(cleanComment, moyen_payement_info),
                moyen_payement_info: moyen_payement_info,
                scan: existingExp ? (existingExp.scan || "") : "",
                manifestation_id: manifestation_id,
                equipement_id: equipement_id,
                num_cheque: num_cheque,
                cheque_encaisse: cheque_encaisse,
                transaction_id: txId,
                reserve_transaction_id: txId
            };
            saveFeteData("feteRuraleExpenses", expObj);
        } else if (id) {
            const prevLinkedExp = (STATE.feteRuraleExpenses || []).find(x => x.transaction_id === id || x.reserve_transaction_id === id);
            if (prevLinkedExp) {
                deleteFeteData("feteRuraleExpenses", prevLinkedExp.id);
            }
        }
    };

    if (isCloudDb()) {
        if (id) {
            db.collection("transactions").doc(id).update(data)
                .then(() => {
                    syncLinkedFeteExpense(id);
                    adjustStockIfProductLinked(produit_id, quantite, type_flux, id);
                    closeModal("modal-transaction");
                    refreshAllViews();
                })
                .catch(err => alert("Erreur d'enregistrement: " + err));
        } else {
            db.collection("transactions").add(data)
                .then((docRef) => {
                    syncLinkedFeteExpense(docRef.id);
                    adjustStockIfProductLinked(produit_id, quantite, type_flux, docRef.id);
                    closeModal("modal-transaction");
                    refreshAllViews();
                })
                .catch(err => alert("Erreur d'enregistrement: " + err));
        }
    } else {
        if (id) {
            const idx = STATE.transactions.findIndex(t => t.id === id);
            STATE.transactions[idx] = { id, ...data };
            syncLinkedFeteExpense(id);
        } else {
            const newId = "tx-" + Date.now();
            STATE.transactions.push({ id: newId, ...data });
            syncLinkedFeteExpense(newId);
            adjustStockIfProductLinked(produit_id, quantite, type_flux, newId);
        }
        saveState();
        closeModal("modal-transaction");
        refreshAllViews();
    }
}

// Adjust stock level of a beverage automatically when a transaction is recorded
function adjustStockIfProductLinked(prodId, qte, typeFlux, txId) {
    if (!prodId) return;
    
    const p = STATE.produits.find(item => item.id === prodId);
    if (!p) return;
    
    let newStock = p.quantite_stock;
    if (typeFlux === "Recette") {
        // Selling drinks: stocks decrease
        newStock -= Number(qte);
    } else {
        // Buying drinks: stocks increase
        newStock += Number(qte);
    }
    
    if (isCloudDb()) {
        db.collection("produits").doc(prodId).update({ quantite_stock: newStock });
    } else {
        p.quantite_stock = newStock;
        saveState();
    }
}

function editTransaction(id) {
    const t = STATE.transactions.find(item => item.id === id);
    if (!t) return;
    
    // Repopulate selects guaranteeing t.manifestation_id is included even if it's from another period
    populateSelectOptions(t.manifestation_id || "");

    document.getElementById("transaction-id").value = t.id;
    document.getElementById("transaction-date").value = t.date_transaction;
    document.getElementById("transaction-moyen").value = t.moyen_payement || "Espèces";
    document.getElementById("transaction-prix").value = Math.abs(t.prix || 0);
    document.getElementById("transaction-quantite").value = t.quantite || 1;
    document.getElementById("transaction-montant").value = Math.abs(t.montant || 0);
    document.getElementById("transaction-paye").checked = t.paye;
    if (document.getElementById("transaction-rapproche")) {
        document.getElementById("transaction-rapproche").checked = isTransactionRapproche(t);
    }
    document.getElementById("transaction-desc").value = (t.description || "").replace(/^\[Déduction Réserve\]\s*/i, "").trim();
    
    if (document.getElementById("transaction-num-cheque")) {
        document.getElementById("transaction-num-cheque").value = t.num_cheque || "";
    }
    if (document.getElementById("transaction-cheque-encaisse")) {
        document.getElementById("transaction-cheque-encaisse").checked = !!t.cheque_encaisse;
    }
    if (document.getElementById("transaction-moyen-info")) {
        document.getElementById("transaction-moyen-info").value = t.moyen_payement_info || t.num_recu || "";
    }
    toggleChequeFields('transaction');

    document.getElementById("transaction-adherent").value = t.adherent_id || "";
    document.getElementById("transaction-manifestation").value = t.manifestation_id || "";
    document.getElementById("transaction-investissement").value = t.investissement_id || "";
    document.getElementById("transaction-produit").value = t.produit_id || "";
    if (document.getElementById("transaction-equipement")) {
        document.getElementById("transaction-equipement").value = t.equipement_id || "";
    }
    
    const flux = t.type_flux || "Dépense";
    setTransactionFluxDisplay(flux);

    // Dynamically filter categories based on the context of this transaction
    updateTransactionCategoriesDropdown();
    // Then set the selected category ID
    document.getElementById("transaction-categorie").value = t.categorie_id;
    
    document.getElementById("transaction-modal-title").innerText = (flux === "Recette") ? "Modifier la Recette" : "Modifier la Dépense";
    openModal("modal-transaction");
}

function toggleChequeFields(prefix) {
    const moyenEl = document.getElementById(prefix + "-moyen");
    const chequeGroup = document.getElementById(prefix + "-cheque-group");
    if (!moyenEl || !chequeGroup) return;

    if (moyenEl.value === "Chèque") {
        chequeGroup.style.display = "flex";
    } else {
        chequeGroup.style.display = "none";
    }
}

function toggleChequeEncaisse(txId, event) {
    if (event) event.stopPropagation();
    if (!hasWritePermission("comptabilite") && !hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const tx = STATE.transactions.find(t => t.id === txId);
    if (!tx) return;

    tx.cheque_encaisse = !tx.cheque_encaisse;

    // Sync linked manifestation expense if present
    const exp = (STATE.feteRuraleExpenses || []).find(e => e.transaction_id === txId);
    if (exp) {
        exp.cheque_encaisse = tx.cheque_encaisse;
        if (isCloudDb()) {
            saveFeteData("feteRuraleExpenses", exp);
        }
    }

    if (isCloudDb()) {
        db.collection("transactions").doc(tx.id).update({
            cheque_encaisse: tx.cheque_encaisse
        }).then(() => refreshAllViews()).catch(err => alert("Erreur d'enregistrement: " + err));
    } else {
        saveState();
        refreshAllViews();
    }
}

function toggleFeteExpenseChequeEncaisse(expId, event) {
    if (event) event.stopPropagation();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const exp = (STATE.feteRuraleExpenses || []).find(e => e.id === expId);
    if (!exp) return;

    exp.cheque_encaisse = !exp.cheque_encaisse;

    if (exp.transaction_id) {
        const tx = STATE.transactions.find(t => t.id === exp.transaction_id);
        if (tx) {
            tx.cheque_encaisse = exp.cheque_encaisse;
            if (isCloudDb()) {
                db.collection("transactions").doc(tx.id).update({ cheque_encaisse: tx.cheque_encaisse });
            }
        }
    }

    if (isCloudDb()) {
        saveFeteData("feteRuraleExpenses", exp, () => refreshAllViews());
    } else {
        saveState();
        refreshAllViews();
    }
}

function toggleFeteExpenseRapproche(expId, event) {
    if (event) event.stopPropagation();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }

    if (expId && expId.startsWith("tx-exp-")) {
        const txId = expId.replace("tx-exp-", "");
        toggleTransactionRapproche(txId, event);
        return;
    }

    const exp = (STATE.feteRuraleExpenses || []).find(e => e.id === expId);
    if (!exp) return;

    const isRap = isTransactionRapproche(exp);
    const newVal = !isRap;
    exp.rapproche = newVal;
    exp.statut = newVal ? "Rapproché" : (exp.paye ? "Payé" : "À payer");
    if (newVal) {
        exp.paye = true;
        if (exp.moyen_payement === "Chèque") exp.cheque_encaisse = true;
    }

    const linkedTxId = exp.transaction_id || exp.reserve_transaction_id;
    if (linkedTxId) {
        const tx = (STATE.transactions || []).find(t => t.id === linkedTxId);
        if (tx) {
            tx.rapproche = newVal;
            tx.statut = exp.statut;
            if (newVal) {
                tx.paye = true;
                if (tx.moyen_payement === "Chèque") tx.cheque_encaisse = true;
            }
            if (isCloudDb()) {
                db.collection("transactions").doc(tx.id).update({
                    rapproche: tx.rapproche,
                    statut: tx.statut,
                    paye: tx.paye,
                    cheque_encaisse: tx.cheque_encaisse || false
                }).catch(err => console.error("Cloud update error:", err));
            }
        }
    }

    if (isCloudDb()) {
        saveFeteData("feteRuraleExpenses", exp, () => {
            refreshBankReconciliationIfActive();
            refreshAllViews();
        });
    } else {
        saveState();
        refreshBankReconciliationIfActive();
        refreshAllViews();
    }
}

function toggleFeteExpensePaid(expId, event) {
    if (event) event.stopPropagation();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }

    if (expId && expId.startsWith("tx-exp-")) {
        const txId = expId.replace("tx-exp-", "");
        toggleTransactionPaid(txId);
        return;
    }

    const exp = (STATE.feteRuraleExpenses || []).find(e => e.id === expId);
    if (!exp) return;

    exp.paye = !exp.paye;
    if (!exp.paye) {
        exp.rapproche = false;
        exp.statut = "À payer";
    } else {
        exp.statut = exp.rapproche ? "Rapproché" : "Payé";
    }

    const linkedTxId = exp.transaction_id || exp.reserve_transaction_id;
    if (linkedTxId) {
        const tx = (STATE.transactions || []).find(t => t.id === linkedTxId);
        if (tx) {
            tx.paye = exp.paye;
            tx.rapproche = exp.rapproche;
            tx.statut = exp.statut;
            if (isCloudDb()) {
                db.collection("transactions").doc(tx.id).update({
                    paye: tx.paye,
                    statut: tx.statut
                }).catch(err => console.error("Cloud update error:", err));
            }
        }
    }

    if (isCloudDb()) {
        saveFeteData("feteRuraleExpenses", exp, () => {
            refreshBankReconciliationIfActive();
            refreshAllViews();
        });
    } else {
        saveState();
        refreshBankReconciliationIfActive();
        refreshAllViews();
    }
}

function toggleFetePartnerRapproche(partId, event) {
    if (event) event.stopPropagation();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }

    const part = (STATE.feteRuralePartners || []).find(p => p.id === partId);
    if (!part) return;

    const isRap = isTransactionRapproche(part);
    const newVal = !isRap;
    part.rapproche = newVal;
    part.statut = newVal ? "Rapproché" : (part.paye ? "Financement Reçu" : "Promesse en attente");
    if (newVal) {
        part.paye = true;
        if (part.moyen_payement === "Chèque") part.cheque_encaisse = true;
    }

    if (isCloudDb()) {
        saveFeteData("feteRuralePartners", part, () => {
            refreshBankReconciliationIfActive();
            refreshAllViews();
        });
    } else {
        saveState();
        refreshBankReconciliationIfActive();
        refreshAllViews();
    }
}

function toggleFeteReceiptRapproche(receiptId, event) {
    if (event) event.stopPropagation();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }

    const rec = (STATE.feteRuraleReceipts || []).find(r => r.id === receiptId);
    if (!rec) return;

    const isRap = isTransactionRapproche(rec);
    const newVal = !isRap;
    rec.rapproche = newVal;
    rec.statut = newVal ? "Rapproché" : "Validé";

    if (isCloudDb()) {
        saveFeteData("feteRuraleReceipts", rec, () => {
            refreshBankReconciliationIfActive();
            refreshAllViews();
        });
    } else {
        saveState();
        refreshBankReconciliationIfActive();
        refreshAllViews();
    }
}

function deleteTransaction(id) {
    if (!hasWritePermission("comptabilite")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (!confirm("Voulez-vous vraiment supprimer cette transaction ?")) return;

    // Delete any linked manifestation expense
    const linkedExp = (STATE.feteRuraleExpenses || []).find(e => e.transaction_id === id || e.reserve_transaction_id === id);
    if (linkedExp) {
        deleteFeteData("feteRuraleExpenses", linkedExp.id);
    }

    // Detach link if transaction came from a Salle des Fêtes booking
    clearTransactionLinkFromSalle(id);

    if (isCloudDb()) {
        db.collection("transactions").doc(id).delete()
            .catch(err => alert("Erreur de suppression: " + err));
    } else {
        STATE.transactions = STATE.transactions.filter(t => t.id !== id);
        saveState();
        refreshAllViews();
    }
}

function toggleTransactionPaid(id) {
    if (!hasWritePermission("comptabilite")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const t = STATE.transactions.find(item => item.id === id);
    if (!t) return;
    
    const newVal = !t.paye;
    
    if (isCloudDb()) {
        db.collection("transactions").doc(id).update({ paye: newVal });
    } else {
        t.paye = newVal;
        saveState();
        refreshAllViews();
    }
}

// Show/hide fields depending on transaction type
function toggleTransactionDetails() {
    const fluxInput = document.getElementById("transaction-flux");
    const flux = fluxInput ? fluxInput.value : "Dépense";
    const catSelect = document.getElementById("transaction-categorie");
    if (!catSelect) return;
    
    // Autofill category suggestions depending on flow
    if (flux === "Recette") {
        const hasCat1 = Array.from(catSelect.options).some(o => o.value === "cat-1");
        if (hasCat1) {
            catSelect.value = "cat-1";
        } else if (catSelect.options.length > 0) {
            catSelect.value = catSelect.options[0].value;
        }
    } else {
        const hasCat9 = Array.from(catSelect.options).some(o => o.value === "cat-9");
        if (hasCat9) {
            catSelect.value = "cat-9";
        } else if (catSelect.options.length > 0) {
            catSelect.value = catSelect.options[0].value;
        }
    }
}

// ============================================================================
// --- 8. ANNUAL FINANCIAL BALANCE SHEET (BILAN) ---
// ============================================================================
/** Computes annual financial balance sheet metrics, breakdowns, and Salle heating figures for a period. */
function computeBilanAnnuelData(period = STATE.currentPeriod) {
    let recTotal = 0;
    let depTotal = 0;

    let catRecTotals = {};
    let catDepTotals = {};
    let manifTotals = {};

    let salleBrutRecettes = 0;
    let salleChauffageEncaisse = 0;
    let salleNetRecettes = 0;
    let chauffageDejaReverse = 0;

    // 1. Process active transactions (filtered by period) — 100% standard accounting totals
    (STATE.transactions || []).forEach(t => {
        if (t.paye && isDateInPeriod(t.date_transaction, period)) {
            const amount = Number(t.montant) || 0;
            const cat = (STATE.categories || []).find(c => c.id === t.categorie_id);
            const catName = cat ? cat.libelle : (t.categorie_nom || "Autre");

            if (!t.manifestation_id || amount < 0) {
                if (t.type_flux === "Recette") {
                    recTotal += amount;
                    catRecTotals[catName] = (catRecTotals[catName] || 0) + amount;
                    if (isLocationSalleTransaction(t, catName)) {
                        const chaufPart = getLinkedSalleHeatingForTransaction(t);
                        salleBrutRecettes += amount;
                        salleChauffageEncaisse += chaufPart;
                        salleNetRecettes += Math.max(0, Math.round((amount - chaufPart) * 100) / 100);
                    }
                } else {
                    depTotal += amount;
                    catDepTotals[catName] = (catDepTotals[catName] || 0) + amount;
                    if (isChauffageMairieExpense(t, catName)) {
                        chauffageDejaReverse += amount;
                    }
                }
            }
        }
    });

    // Collect reservations with heating in the active period for detail table
    const salleChauffageReservations = (STATE.salleReservations || [])
        .filter(r => r && r.statut !== "Annulée" && isDateInPeriod(r.date_debut, period) && getReservationChauffageAmount(r) > 0)
        .sort((a, b) => (a.date_debut || "").localeCompare(b.date_debut || ""));

    let chauffageEnAttente = 0;
    salleChauffageReservations.forEach(r => {
        const linkedTx = r.transaction_id ? (STATE.transactions || []).find(t => t.id === r.transaction_id) : null;
        const isPaid = linkedTx ? !!linkedTx.paye : !!r.paye;
        if (!isPaid) {
            chauffageEnAttente += getReservationChauffageAmount(r);
        }
    });

    const resteAReverserMairie = Math.max(0, Math.round((salleChauffageEncaisse - chauffageDejaReverse) * 100) / 100);

    // 1.b Process manifestation totals using full financial aggregates (stands, receipts, partners, expenses)
    (STATE.manifestations || []).forEach(m => {
        if (isDateInPeriod(m.date_debut, period)) {
            const finances = getManifestationFinances(m.id);
            manifTotals[m.id] = {
                nom: m.nom,
                date: m.date_debut,
                recettes: finances.recettes,
                depenses: finances.depenses
            };
        }
    });

    let totalManifNet = 0;
    Object.keys(manifTotals).forEach(id => {
        totalManifNet += (manifTotals[id].recettes - manifTotals[id].depenses);
    });

    // Calculate total net for shared equipments (inter-association redistribution)
    let totalEquipNet = 0;
    (STATE.sharedEquipments || []).forEach(eq => {
        let eqRec = 0;
        let eqDep = 0;
        (STATE.transactions || []).forEach(t => {
            if (t.equipement_id === eq.id && t.paye && isDateInPeriod(t.date_transaction, period)) {
                const amt = Number(t.montant) || 0;
                if (t.type_flux === "Recette") eqRec += amt;
                else eqDep += amt;
            }
        });
        const eqNet = eqRec - eqDep;
        (eq.partners || []).forEach(p => {
            const pct = Number(p.pourcentage) || 0;
            totalEquipNet += eqNet * (pct / 100);
        });
    });

    const net = recTotal - depTotal + totalManifNet - totalEquipNet;

    return {
        period,
        recTotal,
        depTotal,
        catRecTotals,
        catDepTotals,
        manifTotals,
        totalManifNet,
        totalEquipNet,
        net,
        salleBrutRecettes,
        salleChauffageEncaisse,
        salleNetRecettes,
        chauffageDejaReverse,
        salleChauffageReservations,
        chauffageEnAttente,
        resteAReverserMairie
    };
}

function renderBilanAnnuel() {
    const {
        recTotal,
        depTotal,
        catRecTotals,
        catDepTotals,
        manifTotals,
        totalManifNet,
        totalEquipNet,
        net,
        salleBrutRecettes,
        salleChauffageEncaisse,
        salleNetRecettes,
        chauffageDejaReverse,
        salleChauffageReservations,
        chauffageEnAttente,
        resteAReverserMairie
    } = computeBilanAnnuelData(STATE.currentPeriod);

    // 2. Set stats widgets
    document.getElementById("bilan-total-recettes").innerText = recTotal.toFixed(2) + " €";
    document.getElementById("bilan-total-depenses").innerText = depTotal.toFixed(2) + " €";
    
    const totalManifWidget = document.getElementById("bilan-total-manif");
    if (totalManifWidget) {
        totalManifWidget.innerText = totalManifNet.toFixed(2) + " €";
    }

    const totalEquipWidget = document.getElementById("bilan-total-equipements");
    if (totalEquipWidget) {
        totalEquipWidget.innerText = totalEquipNet.toFixed(2) + " €";
    }

    const netWidget = document.getElementById("bilan-net");
    netWidget.innerText = net.toFixed(2) + " €";
    if (net >= 0) {
        netWidget.parentElement.parentElement.className = "glass-panel metric-card success";
    } else {
        netWidget.parentElement.parentElement.className = "glass-panel metric-card danger";
    }

    // 3. Render Recettes Categories table
    const recCatTable = document.getElementById("bilan-recettes-categories");
    if (recCatTable) {
        if (Object.keys(catRecTotals).length === 0) {
            recCatTable.innerHTML = `<tr><td colspan="2" style="color: var(--text-muted); text-align: center;">Aucune recette enregistrée</td></tr>`;
        } else {
            let rHtml = '';
            Object.keys(catRecTotals).forEach(name => {
                rHtml += `
                    <tr>
                        <td>${name}</td>
                        <td style="font-weight: 600; text-align: right; color: var(--secondary);">${catRecTotals[name].toFixed(2)} €</td>
                    </tr>
                `;
            });
            recCatTable.innerHTML = rHtml;
        }
    }

    // 3b. Render Salle Heating Summary Panel
    const chaufHeaderTotal = document.getElementById("bilan-chauffage-header-total");
    if (chaufHeaderTotal) chaufHeaderTotal.innerText = salleChauffageEncaisse.toFixed(2) + " €";
    const chaufBrutEl = document.getElementById("bilan-chauffage-brut-salle");
    if (chaufBrutEl) chaufBrutEl.innerText = salleBrutRecettes.toFixed(2) + " €";
    const chaufEncEl = document.getElementById("bilan-chauffage-encaisse");
    if (chaufEncEl) chaufEncEl.innerText = salleChauffageEncaisse.toFixed(2) + " €";
    const chaufNetSalleEl = document.getElementById("bilan-chauffage-net-salle");
    if (chaufNetSalleEl) chaufNetSalleEl.innerText = salleNetRecettes.toFixed(2) + " €";
    const chaufRevEl = document.getElementById("bilan-chauffage-deja-reverse");
    if (chaufRevEl) chaufRevEl.innerText = chauffageDejaReverse.toFixed(2) + " €";
    const chaufResteEl = document.getElementById("bilan-chauffage-reste-du");
    if (chaufResteEl) {
        chaufResteEl.innerText = resteAReverserMairie.toFixed(2) + " €" + (chauffageEnAttente > 0 ? ` (+ ${chauffageEnAttente.toFixed(2)} € en attente)` : "");
    }
    const chaufBtn = document.getElementById("btn-bilan-cheque-chauffage-mairie");
    if (chaufBtn) {
        if (resteAReverserMairie > 0) {
            chaufBtn.style.display = "inline-flex";
            chaufBtn.dataset.amount = resteAReverserMairie.toFixed(2);
            chaufBtn.innerHTML = `<i data-lucide="banknote" style="width: 14px; height: 14px;"></i> Enregistrer dépense Chauffage (${resteAReverserMairie.toFixed(2)} €)`;
        } else {
            chaufBtn.style.display = "none";
            chaufBtn.dataset.amount = "0";
        }
    }
    const chaufSummaryBody = document.getElementById("bilan-chauffage-salle-summary");
    if (chaufSummaryBody) {
        if (salleChauffageReservations.length === 0) {
            chaufSummaryBody.innerHTML = `<tr><td colspan="6" style="color: var(--text-muted); text-align: center;">Aucun relevé de chauffage enregistré sur cet exercice</td></tr>`;
        } else {
            let cHtml = "";
            salleChauffageReservations.forEach(r => {
                const locAmt = Math.max(0, Number(r.tarif) || 0);
                const chaufAmt = getReservationChauffageAmount(r);
                const totAmt = locAmt + chaufAmt;
                const linkedTx = r.transaction_id ? (STATE.transactions || []).find(t => t.id === r.transaction_id) : null;
                const isPaid = linkedTx ? !!linkedTx.paye : !!r.paye;
                const statusBadge = isPaid
                    ? `<span class="badge badge-success">Réglé</span>`
                    : `<span class="badge badge-warning">En attente</span>`;
                const titleLine = escapeSalleHtml(r.titre || "Réservation") + (r.locataire ? ` <span style="color: var(--text-muted); font-size: 0.82rem;">(${escapeSalleHtml(r.locataire)})</span>` : "");
                cHtml += `
                    <tr>
                        <td>${formatYmdDisplayFr(r.date_debut)}</td>
                        <td>${titleLine}</td>
                        <td style="text-align: right;">${locAmt.toFixed(2)} €</td>
                        <td style="text-align: right; font-weight: 600; color: #d97706;">${chaufAmt.toFixed(2)} €</td>
                        <td style="text-align: right; font-weight: 600;">${totAmt.toFixed(2)} €</td>
                        <td>${statusBadge}</td>
                    </tr>
                `;
            });
            chaufSummaryBody.innerHTML = cHtml;
        }
    }

    // 4. Render Depenses Categories table
    const depCatTable = document.getElementById("bilan-depenses-categories");
    if (depCatTable) {
        if (Object.keys(catDepTotals).length === 0) {
            depCatTable.innerHTML = `<tr><td colspan="2" style="color: var(--text-muted); text-align: center;">Aucune dépense enregistrée</td></tr>`;
        } else {
            let dHtml = '';
            Object.keys(catDepTotals).forEach(name => {
                dHtml += `
                    <tr>
                        <td>${name}</td>
                        <td style="font-weight: 600; text-align: right; color: var(--danger);">${catDepTotals[name].toFixed(2)} €</td>
                    </tr>
                `;
            });
            depCatTable.innerHTML = dHtml;
        }
    }

    // 5. Render Manifestations list
    const manifSummaryTable = document.getElementById("bilan-manifestations-summary");
    if (manifSummaryTable) {
        if (Object.keys(manifTotals).length === 0) {
            manifSummaryTable.innerHTML = `<tr><td colspan="5" style="color: var(--text-muted); text-align: center;">Aucune manifestation liée à des flux financiers</td></tr>`;
        } else {
            let mHtml = '';
            Object.keys(manifTotals).forEach(id => {
                const m = manifTotals[id];
                const mNet = m.recettes - m.depenses;
                const netColor = mNet >= 0 ? "color: var(--secondary);" : "color: var(--danger);";
                mHtml += `
                    <tr>
                        <td style="font-weight: 500;">${m.nom}</td>
                        <td>${formatDateFrench(new Date(m.date))}</td>
                        <td style="color: var(--secondary);">${m.recettes.toFixed(2)} €</td>
                        <td style="color: var(--danger);">${m.depenses.toFixed(2)} €</td>
                        <td style="${netColor} font-weight: 600;">${mNet.toFixed(2)} €</td>
                    </tr>
                `;
            });
            manifSummaryTable.innerHTML = mHtml;
        }
    }

    // 6. Set headers totals
    const recHeaderTotal = document.getElementById("bilan-recettes-header-total");
    if (recHeaderTotal) recHeaderTotal.innerText = recTotal.toFixed(2) + " €";

    const depHeaderTotal = document.getElementById("bilan-depenses-header-total");
    if (depHeaderTotal) depHeaderTotal.innerText = depTotal.toFixed(2) + " €";

    const manifHeaderTotal = document.getElementById("bilan-manifestations-header-total");
    if (manifHeaderTotal) {
        manifHeaderTotal.innerText = totalManifNet.toFixed(2) + " €";
        if (totalManifNet > 0) {
            manifHeaderTotal.style.color = "var(--secondary)";
        } else if (totalManifNet < 0) {
            manifHeaderTotal.style.color = "var(--danger)";
        } else {
            manifHeaderTotal.style.color = "var(--text-main)";
        }
    }

    // 7. Render Shared Equipments Inter-Association Settlement Summary (Grouped by Association)
    const equipSummaryTable = document.getElementById("bilan-equipements-summary");
    const equipHeaderTotal = document.getElementById("bilan-equipements-header-total");
    if (equipSummaryTable) {
        equipSummaryTable.innerHTML = "";
        const sharedEquips = STATE.sharedEquipments || [];
        
        let associationMap = {};

        sharedEquips.forEach(eq => {
            let eqRec = 0;
            let eqDep = 0;
            let eqTxList = [];

            STATE.transactions.forEach(t => {
                if (t.equipement_id === eq.id && t.paye && isDateInPeriod(t.date_transaction, STATE.currentPeriod)) {
                    const amt = Number(t.montant) || 0;
                    eqTxList.push(t);
                    if (t.type_flux === "Recette") {
                        eqRec += amt;
                    } else {
                        eqDep += amt;
                    }
                }
            });

            const eqNet = eqRec - eqDep;

            (eq.partners || []).forEach(p => {
                const assocName = (p.nom || "").trim();
                if (!assocName) return;

                const pct = Number(p.pourcentage) || 0;
                const pRec = eqRec * (pct / 100);
                const pDep = eqDep * (pct / 100);
                const pNet = eqNet * (pct / 100);

                if (!associationMap[assocName]) {
                    associationMap[assocName] = {
                        nom: assocName,
                        totalRec: 0,
                        totalDep: 0,
                        totalNet: 0,
                        equipments: []
                    };
                }

                associationMap[assocName].totalRec += pRec;
                associationMap[assocName].totalDep += pDep;
                associationMap[assocName].totalNet += pNet;
                associationMap[assocName].equipments.push({
                    eqNom: eq.nom,
                    eqDesc: eq.description,
                    pct,
                    eqRec,
                    eqDep,
                    eqNet,
                    pRec,
                    pDep,
                    pNet,
                    txList: eqTxList
                });
            });
        });

        const assocNames = Object.keys(associationMap);
        let grandTotalAssocNet = 0;

        if (assocNames.length === 0) {
            equipSummaryTable.innerHTML = `<tr><td colspan="5" style="color: var(--text-muted); text-align: center;">Aucune association partenaire configurée ou transaction liée.</td></tr>`;
        } else {
            assocNames.forEach(name => {
                const assoc = associationMap[name];
                grandTotalAssocNet += assoc.totalNet;

                let eqBadges = assoc.equipments.map(item => `
                    <span class="badge badge-primary" style="margin-right: 4px; margin-bottom: 4px; font-size: 0.8rem; display: inline-block;">
                        <i data-lucide="tent" style="width: 11px; height: 11px; vertical-align: middle; margin-right: 3px;"></i>${item.eqNom} (${item.pct}%)
                    </span>
                `).join("");

                let statusBadge = "";
                if (assoc.totalNet > 0) {
                    statusBadge = `<span class="badge badge-warning" style="font-weight: 700; font-size: 0.9rem; padding: 6px 12px;">Dû à l'association : ${assoc.totalNet.toFixed(2)} €</span>`;
                } else if (assoc.totalNet < 0) {
                    statusBadge = `<span class="badge badge-success" style="font-weight: 700; font-size: 0.9rem; padding: 6px 12px;">À percevoir : ${Math.abs(assoc.totalNet).toFixed(2)} €</span>`;
                } else {
                    statusBadge = `<span class="badge" style="background: rgba(255,255,255,0.05); color: var(--text-muted); font-size: 0.85rem; padding: 6px 12px;">Solde nul : 0.00 €</span>`;
                }

                const row = document.createElement("tr");
                row.className = "hoverable-row";
                row.innerHTML = `
                    <td style="font-weight: 700; font-size: 0.95rem; cursor: pointer;">
                        <i data-lucide="building-2" style="width: 15px; height: 15px; color: var(--primary); vertical-align: middle; margin-right: 6px;"></i>
                        ${assoc.nom}
                        <i data-lucide="info" style="width: 13px; height: 13px; color: var(--primary); opacity: 0.7; margin-left: 4px;" title="Survoler pour le détail"></i>
                    </td>
                    <td style="cursor: pointer;">${eqBadges}</td>
                    <td style="color: var(--secondary); font-weight: 600; cursor: pointer;">${assoc.totalRec.toFixed(2)} €</td>
                    <td style="color: var(--danger); font-weight: 600; cursor: pointer;">${assoc.totalDep.toFixed(2)} €</td>
                    <td style="cursor: pointer;">${statusBadge}</td>
                    <td style="text-align: center;">
                        <button class="btn btn-secondary btn-sm" onclick="event.stopPropagation(); generatePartnerInvoice('${assoc.nom.replace(/'/g, "\\'")}')" title="Éditer la Facture / Décompte Officiel" style="display: inline-flex; align-items: center; gap: 6px; font-size: 0.8rem; padding: 6px 12px; background: rgba(99, 102, 241, 0.15); border: 1px solid rgba(99, 102, 241, 0.3); color: var(--primary); font-weight: 600;">
                            <i data-lucide="file-text" style="width: 14px; height: 14px;"></i> Facture / Décompte
                        </button>
                    </td>
                `;

                row.onmouseenter = (e) => showAssociationDetailsPopover(e, assoc);
                row.onmouseleave = hideEquipmentDetailsPopover;

                equipSummaryTable.appendChild(row);
            });

            if (typeof lucide !== 'undefined') lucide.createIcons();
        }

        if (equipHeaderTotal) {
            equipHeaderTotal.innerText = grandTotalAssocNet.toFixed(2) + " €";
            if (grandTotalAssocNet > 0) equipHeaderTotal.style.color = "var(--warning)";
            else if (grandTotalAssocNet < 0) equipHeaderTotal.style.color = "var(--secondary)";
            else equipHeaderTotal.style.color = "var(--text-main)";
        }
    }
    safeCreateIcons();
}

async function openChauffageMairieExpenseModal(amountOverride = null) {
    if (!hasWritePermission("comptabilite")) {
        alert("Action non autorisée sur la comptabilité.");
        return;
    }
    const cat = await ensureChauffageSalleCategory();
    const btn = document.getElementById("btn-bilan-cheque-chauffage-mairie");
    const rawAmt = amountOverride !== null ? Number(amountOverride) : Number(btn?.dataset?.amount || 0);
    const amount = Math.max(0, Math.round((rawAmt || 0) * 100) / 100);

    openNewTransactionModal("Dépense");

    const catEl = document.getElementById("transaction-categorie");
    if (catEl && cat?.id) {
        catEl.value = cat.id;
    }
    const moyenEl = document.getElementById("transaction-moyen");
    if (moyenEl) {
        moyenEl.value = "Chèque";
        toggleChequeFields("transaction");
    }
    const prixEl = document.getElementById("transaction-prix");
    if (prixEl && amount > 0) {
        prixEl.value = amount.toFixed(2);
        calcTransactionMontant();
    }
    const descEl = document.getElementById("transaction-desc");
    if (descEl) {
        descEl.value = `Chauffage Salle des Fêtes — Chèque Mairie (Saison ${STATE.currentPeriod})`;
    }
}

// ============================================================================
// --- 9. MANIFESTATIONS (EVENTS) MANAGEMENT ---
// ============================================================================
function getManifestationFinances(manifId) {
    let recettes = 0;
    let depenses = 0;

    // 1. Stand receipts
    const receipts = (STATE.feteRuraleReceipts || []).filter(r => r.manifestation_id === manifId);
    receipts.forEach(r => {
        recettes += Number(r.montant) || 0;
    });

    // 2. Paid partner sponsorships
    const partners = (STATE.feteRuralePartners || []).filter(p => p.manifestation_id === manifId);
    partners.forEach(p => {
        if (p.paye) {
            recettes += Number(p.montant_sponsoring) || 0;
        }
    });

    // 3. Other recettes from general transactions linked to this manifestation
    (STATE.transactions || []).forEach(t => {
        if (t.manifestation_id === manifId && t.type_flux === "Recette" && t.paye) {
            recettes += Number(t.montant) || 0;
        }
    });

    // 4. Stands cash floats (fonds de caisse)
    const stands = (STATE.feteRuraleStands || []).filter(s => s.manifestation_id === manifId);
    stands.forEach(s => {
        depenses += Number(s.fond_de_caisse) || 0;
    });

    // 5. Manifestation specific expenses
    const expenses = (STATE.feteRuraleExpenses || []).filter(e => e.manifestation_id === manifId);
    const countedTxIds = new Set();
    expenses.forEach(e => {
        depenses += Math.abs(Number(e.montant)) || 0;
        if (e.transaction_id) countedTxIds.add(e.transaction_id);
        if (e.reserve_transaction_id) countedTxIds.add(e.reserve_transaction_id);
    });

    // 6. Other expenses from general transactions linked to this manifestation not already counted
    (STATE.transactions || []).forEach(t => {
        if (t.manifestation_id === manifId && t.type_flux === "Dépense" && t.paye && !countedTxIds.has(t.id)) {
            depenses += Math.abs(Number(t.montant)) || 0;
        }
    });

    return {
        recettes,
        depenses,
        bilan: recettes - depenses
    };
}

function renderManifestationsList() {
    const listBody = document.getElementById("manifestations-table-body");
    listBody.innerHTML = "";

    if (STATE.manifestations.length === 0) {
        listBody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 32px;">Aucun événement créé</td></tr>`;
        return;
    }

    // Calculate finances and clone for sorting (filtered by period)
    const list = STATE.manifestations.filter(m => isDateInPeriod(m.date_debut, STATE.currentPeriod)).map(m => {
        const finances = getManifestationFinances(m.id);
        return {
            ...m,
            recettes: finances.recettes,
            depenses: finances.depenses,
            bilan: finances.bilan
        };
    });

    // Sort manifestations dynamically
    const sortField = SORTS.manifestations.field;
    const sortDirection = SORTS.manifestations.direction === 'asc' ? 1 : -1;
    list.sort((a, b) => {
        let valA, valB;
        if (sortField === 'date_debut' || sortField === 'date_fin') {
            valA = new Date(a[sortField]);
            valB = new Date(b[sortField]);
        } else if (sortField === 'recettes' || sortField === 'depenses' || sortField === 'bilan') {
            valA = Number(a[sortField]) || 0;
            valB = Number(b[sortField]) || 0;
        } else {
            valA = (a[sortField] || "").toString().toLowerCase();
            valB = (b[sortField] || "").toString().toLowerCase();
        }
        
        if (valA < valB) return -1 * sortDirection;
        if (valA > valB) return 1 * sortDirection;
        return 0;
    });

    let manifRowsHtml = '';
    list.forEach(m => {
        const rSum = m.recettes;
        const dSum = m.depenses;
        const net = m.bilan;
        const netColor = net >= 0 ? "color: var(--secondary);" : "color: var(--danger);";
        
        manifRowsHtml += `
            <tr>
                <td style="font-weight: 500;">${m.nom || 'Sans titre'}</td>
                <td>${m.date_debut ? formatDateFrench(new Date(m.date_debut)) : '-'}</td>
                <td>${m.date_fin ? formatDateFrench(new Date(m.date_fin)) : '-'}</td>
                <td>${(m.lieu && m.lieu !== 'undefined') ? m.lieu : '-'}</td>
                <td style="color: var(--secondary);">${rSum.toFixed(2)} €</td>
                <td style="color: var(--danger);">${dSum.toFixed(2)} €</td>
                <td style="${netColor} font-weight: 600;">${net.toFixed(2)} €</td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-success btn-icon-only" onclick="openManifestationExpenseModalDirectly('${m.id}')" title="Ajouter une dépense">
                            <i data-lucide="plus" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" onclick="showManifestationDetails('${m.id}')" title="Voir bilan analytique détaillé">
                            <i data-lucide="bar-chart-2" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" onclick="editManifestation('${m.id}')" title="Modifier">
                            <i data-lucide="edit-3" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" style="color: var(--danger);" onclick="deleteManifestation('${m.id}')" title="Supprimer">
                            <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });
    listBody.innerHTML = manifRowsHtml;

    safeCreateIcons();
    updateSortIndicators('manifestations');
}

function openTransactionModalWithManifestation(manifestationId) {
    // 1. Reset form
    document.getElementById("form-transaction").reset();
    document.getElementById("transaction-id").value = "";
    document.getElementById("transaction-modal-title").innerText = "Saisir Transaction";
    
    // 2. Set default date to today
    document.getElementById("transaction-date").value = formatDate(new Date());
    
    // 3. Set default amounts and state
    document.getElementById("transaction-flux").value = "Recette";
    document.getElementById("transaction-quantite").value = 1;
    document.getElementById("transaction-prix").value = "";
    document.getElementById("transaction-montant").value = "";
    document.getElementById("transaction-paye").checked = true;
    if (document.getElementById("transaction-rapproche")) {
        document.getElementById("transaction-rapproche").checked = false;
    }
    
    // 4. Pre-select manifestation
    document.getElementById("transaction-manifestation").value = manifestationId;
    
    // 5. Populate and select dynamic category
    updateTransactionCategoriesDropdown();
    document.getElementById("transaction-categorie").value = "cat-11"; // "Buvette & Restauration (Événement)"
    
    // 6. Open modal
    openModal("modal-transaction");
}

function showManifestationDetails(id) {
    const m = STATE.manifestations.find(item => item.id === id);
    if (!m) return;
    
    document.getElementById("manifestation-details-title").innerText = `Bilan détaillé : ${m.nom}`;
    
    activeManifestationId = id;
    
    const normalLayout = document.getElementById("normal-manif-details-layout");
    const specialLayout = document.getElementById("special-manif-details-layout");
    
    if (normalLayout) normalLayout.style.display = "none";
    if (specialLayout) {
        specialLayout.style.display = "block";
        // Reset subtabs to dashboard active
        specialLayout.querySelectorAll(".sub-tab-btn").forEach(b => {
            if (b.getAttribute("data-subtab") === "manif-dashboard") {
                b.classList.add("active");
            } else {
                b.classList.remove("active");
            }
        });
        specialLayout.querySelectorAll(".accounting-sub-pane").forEach(p => {
            if (p.id === "subtab-manif-dashboard") {
                p.classList.add("active");
            } else {
                p.classList.remove("active");
            }
        });
    }
    
    renderFeteRurale();

    const panel = document.getElementById("manifestation-details-panel");
    if (panel) {
        panel.style.display = "block";
        setTimeout(() => {
            panel.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 60);
    }
}

function closeManifestationDetails() {
    const panel = document.getElementById("manifestation-details-panel");
    if (panel) panel.style.display = "none";
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function saveManifestation(e) {
    e.preventDefault();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("manifestation-id").value;
    const nom = document.getElementById("manifestation-nom").value.trim() || "Nouvelle Manifestation";
    const date_debut = document.getElementById("manifestation-debut").value || formatDate(new Date());
    const date_fin = document.getElementById("manifestation-fin").value || date_debut;
    const lieu = document.getElementById("manifestation-lieu").value.trim() || "";

    const data = { nom, date_debut, date_fin, lieu };

    if (isCloudDb()) {
        if (id) {
            db.collection("manifestations").doc(id).update(data)
                .then(() => closeModal("modal-manifestation"))
                .catch(err => alert("Erreur d'enregistrement: " + err));
        } else {
            db.collection("manifestations").add(data)
                .then(() => closeModal("modal-manifestation"))
                .catch(err => alert("Erreur d'enregistrement: " + err));
        }
    } else {
        if (id) {
            const idx = STATE.manifestations.findIndex(m => m.id === id);
            STATE.manifestations[idx] = { id, ...data };
        } else {
            const newId = "man-" + Date.now();
            STATE.manifestations.push({ id: newId, ...data });
        }
        saveState();
        closeModal("modal-manifestation");
        refreshAllViews();
    }
}

function editManifestation(id) {
    const m = STATE.manifestations.find(item => item.id === id);
    if (!m) return;
    
    document.getElementById("manifestation-id").value = m.id;
    document.getElementById("manifestation-nom").value = m.nom;
    document.getElementById("manifestation-debut").value = m.date_debut;
    document.getElementById("manifestation-fin").value = m.date_fin;
    document.getElementById("manifestation-lieu").value = m.lieu;
    
    document.getElementById("manifestation-modal-title").innerText = "Modifier la Manifestation";
    openModal("modal-manifestation");
}

function deleteManifestation(id) {
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (!confirm("Voulez-vous vraiment supprimer cet événement ?")) return;

    if (isCloudDb()) {
        db.collection("manifestations").doc(id).delete()
            .catch(err => alert("Erreur: " + err));
    } else {
        STATE.manifestations = STATE.manifestations.filter(m => m.id !== id);
        saveState();
        refreshAllViews();
    }
}

// ============================================================================
// --- 10. STOCKS & BEVERAGES (RESERVE BOISSONS) ---
// ============================================================================
function renderProduitsList() {
    // Calcul du total en euros de la réserve et des indicateurs de stock
    let totalStockValue = 0;
    let totalStockQuantity = 0;
    let lowStockCount = 0;

    (STATE.produits || []).forEach(p => {
        const qty = Number(p.quantite_stock) || 0;
        const price = Number(p.prix) || 0;
        const seuil = Number(p.seuil_alerte) || 0;
        totalStockValue += (qty * price);
        totalStockQuantity += qty;
        if (qty <= seuil) {
            lowStockCount++;
        }
    });

    const valEl = document.getElementById("reserve-total-valeur");
    if (valEl) valEl.innerText = totalStockValue.toFixed(2) + " €";

    const qtyEl = document.getElementById("reserve-total-quantite");
    if (qtyEl) qtyEl.innerText = totalStockQuantity;

    const refsEl = document.getElementById("reserve-total-produits");
    if (refsEl) refsEl.innerText = (STATE.produits || []).length;

    const alertEl = document.getElementById("reserve-stock-alerts");
    if (alertEl) alertEl.innerText = lowStockCount;

    const listBody = document.getElementById("produits-table-body");
    if (!listBody) return;
    listBody.innerHTML = "";

    if (STATE.produits.length === 0) {
        listBody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 32px;">Aucune boisson enregistrée</td></tr>`;
        return;
    }

    // Clone and calculate status for sorting
    const list = STATE.produits.map(p => {
        const isCritical = p.quantite_stock <= p.seuil_alerte;
        return {
            ...p,
            statut: isCritical ? 1 : 0
        };
    });

    // Sort products dynamically
    const sortField = SORTS.produits.field;
    const sortDirection = SORTS.produits.direction === 'asc' ? 1 : -1;
    list.sort((a, b) => {
        let valA, valB;
        if (sortField === 'prix' || sortField === 'quantite_stock' || sortField === 'seuil_alerte' || sortField === 'statut') {
            valA = Number(a[sortField]) || 0;
            valB = Number(b[sortField]) || 0;
        } else {
            valA = (a[sortField] || "").toString().toLowerCase();
            valB = (b[sortField] || "").toString().toLowerCase();
        }
        
        if (valA < valB) return -1 * sortDirection;
        if (valA > valB) return 1 * sortDirection;
        return 0;
    });

    let prodRowsHtml = '';
    list.forEach(p => {
        const isCritical = p.quantite_stock <= p.seuil_alerte;
        const statusBadgeClass = isCritical ? 'badge-danger' : 'badge-success';
        const statusLabel = isCritical ? 'Alerte Stock' : 'Stock OK';
        
        // Progress bar percentage (cap at double threshold)
        const doubleSeuil = p.seuil_alerte * 2 || 1;
        const percent = Math.min(100, (p.quantite_stock / doubleSeuil) * 100);
        const progressFillColor = isCritical ? 'var(--danger)' : 'var(--secondary)';
        
        prodRowsHtml += `
            <tr class="stock-item-row-tr">
                <td style="font-weight: 500;">${p.nom_boisson}</td>
                <td>${Number(p.prix).toFixed(2)} €</td>
                <td>
                    <div style="display: flex; align-items: center;">
                        <span style="font-weight: 600; min-width: 40px;">${p.quantite_stock}</span>
                        <div class="stock-progress-bar-bg">
                            <div class="stock-progress-bar-fill" style="width: ${percent}%; background-color: ${progressFillColor};"></div>
                        </div>
                    </div>
                </td>
                <td>${p.seuil_alerte}</td>
                <td><span class="badge ${statusBadgeClass}">${statusLabel}</span></td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-icon-only" onclick="editProduit('${p.id}')" title="Modifier">
                            <i data-lucide="edit-3" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" style="color: var(--danger);" onclick="deleteProduit('${p.id}')" title="Supprimer">
                            <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });
    listBody.innerHTML = prodRowsHtml;

    safeCreateIcons();
    updateSortIndicators('produits');
}

function saveProduit(e) {
    e.preventDefault();
    if (!hasWritePermission("reserve")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("produit-id").value;
    const nom_boisson = document.getElementById("produit-nom").value;
    const prix = Number(document.getElementById("produit-prix").value) || 0;
    const quantite_stock = Number(document.getElementById("produit-stock").value) || 0;
    const seuil_alerte = Number(document.getElementById("produit-seuil").value) || 0;

    const data = { nom_boisson, prix, quantite_stock, seuil_alerte };

    if (isCloudDb()) {
        if (id) {
            db.collection("produits").doc(id).update(data)
                .then(() => closeModal("modal-produit"))
                .catch(err => alert("Erreur d'enregistrement: " + err));
        } else {
            db.collection("produits").add(data)
                .then(() => closeModal("modal-produit"))
                .catch(err => alert("Erreur d'enregistrement: " + err));
        }
    } else {
        if (id) {
            const idx = STATE.produits.findIndex(p => p.id === id);
            STATE.produits[idx] = { id, ...data };
        } else {
            const newId = "prod-" + Date.now();
            STATE.produits.push({ id: newId, ...data });
        }
        saveState();
        closeModal("modal-produit");
        refreshAllViews();
    }
}

function editProduit(id) {
    const p = STATE.produits.find(item => item.id === id);
    if (!p) return;
    
    document.getElementById("produit-id").value = p.id;
    document.getElementById("produit-nom").value = p.nom_boisson;
    document.getElementById("produit-prix").value = p.prix;
    document.getElementById("produit-stock").value = p.quantite_stock;
    document.getElementById("produit-seuil").value = p.seuil_alerte;
    
    document.getElementById("produit-modal-title").innerText = "Modifier le Produit";
    openModal("modal-produit");
}

function deleteProduit(id) {
    if (!hasWritePermission("reserve")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (!confirm("Voulez-vous vraiment supprimer ce produit de la réserve ?")) return;

    if (isCloudDb()) {
        db.collection("produits").doc(id).delete()
            .catch(err => alert("Erreur de suppression: " + err));
    } else {
        STATE.produits = STATE.produits.filter(p => p.id !== id);
        saveState();
        refreshAllViews();
    }
}

// --- YEAR-END INVENTORY ADJUSTMENT PROCESS ---
function openInventoryModal() {
    const tableBody = document.getElementById("inventory-table-body");
    tableBody.innerHTML = "";

    if (STATE.produits.length === 0) {
        alert("Aucun produit enregistré à inventorier.");
        return;
    }

    STATE.produits.forEach(p => {
        tableBody.innerHTML += `
            <tr data-prod-id="${p.id}">
                <td style="font-weight: 500;">${p.nom_boisson}</td>
                <td id="inv-theo-${p.id}">${p.quantite_stock}</td>
                <td>
                    <input type="number" style="width: 100px; padding: 6px;" id="inv-real-${p.id}" value="${p.quantite_stock}" min="0" oninput="calcInventoryDiff('${p.id}')">
                </td>
                <td id="inv-diff-qty-${p.id}" style="font-weight: 600;">0</td>
                <td id="inv-diff-val-${p.id}" style="font-weight: 600;">0.00 €</td>
            </tr>
        `;
    });

    openModal("modal-inventory");
}

function calcInventoryDiff(id) {
    const theo = Number(document.getElementById(`inv-theo-${id}`).innerText);
    const real = Number(document.getElementById(`inv-real-${id}`).value) || 0;
    const diff = real - theo;
    
    const p = STATE.produits.find(item => item.id === id);
    const price = p ? p.prix : 0;
    const diffVal = diff * price;

    const diffQtyCell = document.getElementById(`inv-diff-qty-${id}`);
    const diffValCell = document.getElementById(`inv-diff-val-${id}`);
    
    diffQtyCell.innerText = (diff > 0 ? "+" : "") + diff;
    diffValCell.innerText = (diffVal > 0 ? "+" : "") + diffVal.toFixed(2) + " €";
    
    if (diff > 0) {
        diffQtyCell.style.color = "var(--secondary)";
        diffValCell.style.color = "var(--secondary)";
    } else if (diff < 0) {
        diffQtyCell.style.color = "var(--danger)";
        diffValCell.style.color = "var(--danger)";
    } else {
        diffQtyCell.style.color = "var(--text-main)";
        diffValCell.style.color = "var(--text-main)";
    }
}

function saveInventoryAdjustments(e) {
    e.preventDefault();
    if (!hasWritePermission("reserve")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const rows = document.querySelectorAll("#inventory-table-body tr");
    const todayStr = formatDate(new Date());
    
    let totalAdjustmentVal = 0;
    let adjustmentsMade = [];

    rows.forEach(row => {
        const prodId = row.getAttribute("data-prod-id");
        const theo = Number(document.getElementById(`inv-theo-${prodId}`).innerText);
        const real = Number(document.getElementById(`inv-real-${prodId}`).value) || 0;
        const diff = real - theo;
        
        if (diff !== 0) {
            const p = STATE.produits.find(item => item.id === prodId);
            const price = p ? p.prix : 0;
            const value = diff * price;
            totalAdjustmentVal += value;
            
            adjustmentsMade.push({
                prodId: prodId,
                name: p.nom_boisson,
                newQty: real,
                diffQty: diff,
                diffVal: value
            });
        }
    });

    if (adjustmentsMade.length === 0) {
        alert("Aucun écart de stock constaté. Aucun ajustement requis.");
        closeModal("modal-inventory");
        return;
    }

    // Save actual inventories and log correction transactions
    if (isCloudDb()) {
        adjustmentsMade.forEach(adj => {
            // Update stock
            db.collection("produits").doc(adj.prodId).update({ quantite_stock: adj.newQty });
            
            // Log accounting adjustment transaction
            const flux = adj.diffVal > 0 ? "Recette" : "Dépense";
            const amt = Math.abs(adj.diffVal);
            
            db.collection("transactions").add({
                type_flux: flux,
                date_transaction: todayStr,
                categorie_id: "cat-9", // Ajustement Inventaire
                moyen_payement: "Virement",
                prix: amt,
                quantite: 1,
                montant: amt,
                paye: true,
                description: `Ajustement inventaire fin d'année - ${adj.name} (Écart: ${adj.diffQty})`,
                adherent_id: "", manifestation_id: "", investissement_id: "", produit_id: adj.prodId
            });
        });
    } else {
        adjustmentsMade.forEach(adj => {
            // Update stock
            const p = STATE.produits.find(item => item.id === adj.prodId);
            p.quantite_stock = adj.newQty;
            
            // Log transaction
            const flux = adj.diffVal > 0 ? "Recette" : "Dépense";
            const amt = Math.abs(adj.diffVal);
            
            STATE.transactions.push({
                id: "tx-" + Date.now() + Math.random().toString(36).substr(2, 4),
                type_flux: flux,
                date_transaction: todayStr,
                categorie_id: "cat-9", // Ajustement Inventaire
                moyen_payement: "Virement",
                prix: amt,
                quantite: 1,
                montant: amt,
                paye: true,
                description: `Ajustement inventaire fin d'année - ${adj.name} (Écart: ${adj.diffQty})`,
                adherent_id: "", manifestation_id: "", investissement_id: "", produit_id: adj.prodId
            });
        });
        saveState();
        refreshAllViews();
    }

    alert(`Inventaire validé ! ${adjustmentsMade.length} boissons ajustées. Impact comptable : ${totalAdjustmentVal.toFixed(2)} €`);
    closeModal("modal-inventory");
}

// ============================================================================
// --- 11. INVESTISSEMENTS (ASSETS & AMORTIZATION) ---
// ============================================================================
function renderInvestissementsList() {
    const listBody = document.getElementById("investissements-table-body");
    listBody.innerHTML = "";

    // Clone and calculate values for sorting (filtered by period)
    const list = STATE.investissements.filter(inv => isDateInPeriod(inv.date_acquisition, STATE.currentPeriod)).map(inv => {
        const dateAchat = new Date(inv.date_acquisition);
        const duration = Number(inv.duree_amortissement_ans) || 0;
        const cost = Number(inv.montant_achat);
        const yearsElapsed = getYearsSince(dateAchat);
        
        let residualValue = cost;
        if (duration > 0) {
            if (yearsElapsed < duration) {
                residualValue = cost * (1 - (yearsElapsed / duration));
            } else {
                residualValue = 0;
            }
        }
        return {
            ...inv,
            valeur_residuelle: residualValue
        };
    });

    if (list.length === 0) {
        listBody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 32px;">Aucun investissement enregistré pour cette période</td></tr>`;
        return;
    }

    // Sort investments dynamically
    const sortField = SORTS.investissements.field;
    const sortDirection = SORTS.investissements.direction === 'asc' ? 1 : -1;
    list.sort((a, b) => {
        let valA, valB;
        if (sortField === 'date_acquisition') {
            valA = new Date(a[sortField]);
            valB = new Date(b[sortField]);
        } else if (sortField === 'montant_achat' || sortField === 'duree_amortissement_ans' || sortField === 'valeur_residuelle') {
            valA = Number(a[sortField]) || 0;
            valB = Number(b[sortField]) || 0;
        } else {
            valA = (a[sortField] || "").toString().toLowerCase();
            valB = (b[sortField] || "").toString().toLowerCase();
        }
        
        if (valA < valB) return -1 * sortDirection;
        if (valA > valB) return 1 * sortDirection;
        return 0;
    });

    let invRowsHtml = '';
    list.forEach(inv => {
        const dateAchat = new Date(inv.date_acquisition);
        const dateStr = formatDateFrench(dateAchat);
        const duration = Number(inv.duree_amortissement_ans) || 0;
        const cost = Number(inv.montant_achat);
        const residualValue = inv.valeur_residuelle;
        
        const durationStr = duration > 0 ? `${duration} ans` : "Non amorti";

        invRowsHtml += `
            <tr>
                <td style="font-weight: 500;">${inv.libelle}</td>
                <td>${dateStr}</td>
                <td>${cost.toFixed(2)} €</td>
                <td>${durationStr}</td>
                <td style="font-weight: 600; color: var(--primary);">${residualValue.toFixed(2)} €</td>
                <td><span class="badge badge-primary">${inv.etat}</span></td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-icon-only" onclick="editInvestissement('${inv.id}')" title="Modifier">
                            <i data-lucide="edit-3" style="width: 16px; height: 16px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" style="color: var(--danger);" onclick="deleteInvestissement('${inv.id}')" title="Supprimer">
                            <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });
    listBody.innerHTML = invRowsHtml;

    safeCreateIcons();
    updateSortIndicators('investissements');
}

function saveInvestissement(e) {
    e.preventDefault();
    if (!hasWritePermission("investissements")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("investissement-id").value;
    const libelle = document.getElementById("invest-libelle").value;
    const date_acquisition = document.getElementById("invest-date").value;
    const montant_achat = Number(document.getElementById("invest-montant").value) || 0;
    const rawAmortVal = document.getElementById("invest-amort").value;
    const duree_amortissement_ans = rawAmortVal !== "" ? (Number(rawAmortVal) || 0) : 0;
    const etat = document.getElementById("invest-etat").value;
    const moyen = document.getElementById("invest-moyen") ? document.getElementById("invest-moyen").value : "Virement";
    const num_cheque = document.getElementById("invest-num-cheque") ? document.getElementById("invest-num-cheque").value.trim() : "";
    const cheque_encaisse = document.getElementById("invest-cheque-encaisse") ? document.getElementById("invest-cheque-encaisse").checked : false;

    const data = { libelle, date_acquisition, montant_achat, duree_amortissement_ans, etat, moyen_payement: moyen, num_cheque, cheque_encaisse };

    if (isCloudDb()) {
        if (id) {
            db.collection("investissements").doc(id).update(data)
                .then(() => closeModal("modal-investissement"))
                .catch(err => alert("Erreur d'enregistrement: " + err));
        } else {
            // Also log an automated accounting transaction when investment is created
            db.collection("investissements").add(data)
                .then(docRef => {
                    db.collection("transactions").add({
                        type_flux: "Dépense",
                        date_transaction: date_acquisition,
                        categorie_id: "cat-8", // Investissement Amortissable
                        moyen_payement: moyen,
                        num_cheque: num_cheque,
                        cheque_encaisse: cheque_encaisse,
                        prix: montant_achat,
                        quantite: 1,
                        montant: montant_achat,
                        paye: true,
                        description: `Achat investissement - ${libelle}`,
                        adherent_id: "", manifestation_id: "", investissement_id: docRef.id, produit_id: ""
                    });
                    closeModal("modal-investissement");
                })
                .catch(err => alert("Erreur: " + err));
        }
    } else {
        if (id) {
            const idx = STATE.investissements.findIndex(inv => inv.id === id);
            STATE.investissements[idx] = { id, ...data };
        } else {
            const newId = "inv-" + Date.now();
            STATE.investissements.push({ id: newId, ...data });
            
            // Log automatic transaction
            STATE.transactions.push({
                id: "tx-" + Date.now(),
                type_flux: "Dépense",
                date_transaction: date_acquisition,
                categorie_id: "cat-8", // Investissement Amortissable
                moyen_payement: moyen,
                num_cheque: num_cheque,
                cheque_encaisse: cheque_encaisse,
                prix: montant_achat,
                quantite: 1,
                montant: montant_achat,
                paye: true,
                description: `Achat investissement - ${libelle}`,
                adherent_id: "", manifestation_id: "", investissement_id: newId, produit_id: ""
            });
        }
        saveState();
        closeModal("modal-investissement");
        refreshAllViews();
    }
}

function editInvestissement(id) {
    const inv = STATE.investissements.find(item => item.id === id);
    if (!inv) return;
    
    document.getElementById("investissement-id").value = inv.id;
    document.getElementById("invest-libelle").value = inv.libelle;
    document.getElementById("invest-date").value = inv.date_acquisition;
    document.getElementById("invest-montant").value = inv.montant_achat;
    document.getElementById("invest-amort").value = inv.duree_amortissement_ans;
    document.getElementById("invest-etat").value = inv.etat;
    if (document.getElementById("invest-moyen")) {
        document.getElementById("invest-moyen").value = inv.moyen_payement || "Virement";
    }
    if (document.getElementById("invest-num-cheque")) {
        document.getElementById("invest-num-cheque").value = inv.num_cheque || "";
    }
    if (document.getElementById("invest-cheque-encaisse")) {
        document.getElementById("invest-cheque-encaisse").checked = !!inv.cheque_encaisse;
    }
    toggleChequeFields('invest');
    
    document.getElementById("investissement-modal-title").innerText = "Modifier l'Investissement";
    openModal("modal-investissement");
}

function deleteInvestissement(id) {
    if (!hasWritePermission("investissements")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (!confirm("Voulez-vous vraiment supprimer cet investissement ?")) return;

    if (isCloudDb()) {
        db.collection("investissements").doc(id).delete()
            .catch(err => alert("Erreur: " + err));
    } else {
        STATE.investissements = STATE.investissements.filter(inv => inv.id !== id);
        saveState();
        refreshAllViews();
    }
}

// ============================================================================
// --- 12. MEETING NOTES (REUNIONS & NOTES) ---
// ============================================================================
function renderNotesList() {
    const listBody = document.getElementById("notes-sidebar-list");
    listBody.innerHTML = "";

    // Sort notes descending by date (filtered by period)
    const sortedNotes = [...STATE.notes]
        .filter(n => isDateInPeriod(n.date_reunion, STATE.currentPeriod))
        .sort((a,b) => new Date(b.date_reunion) - new Date(a.date_reunion));

    if (sortedNotes.length === 0) {
        listBody.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 20px;">Aucune note rédigée pour cette période</div>`;
        return;
    }

    let notesHtml = '';
    sortedNotes.forEach(n => {
        const activeClass = selectedNoteId === n.id ? "active" : "";
        notesHtml += `
            <div class="note-item-card ${activeClass}" onclick="selectNote('${n.id}')">
                <h3>${n.titre}</h3>
                <div class="note-date">${formatDateFrench(new Date(n.date_reunion))}</div>
            </div>
        `;
    });
    listBody.innerHTML = notesHtml;
}

function selectNote(id) {
    selectedNoteId = id;
    renderNotesList();

    const n = STATE.notes.find(item => item.id === id);
    if (!n) return;

    document.getElementById("note-view-title").innerText = n.titre;
    document.getElementById("note-view-date").innerText = "Date de réunion : " + formatDateFrench(new Date(n.date_reunion));
    
    // Tag display
    const tagSpan = document.getElementById("note-view-tag");
    tagSpan.innerText = "";
    if (n.manifestation_id) {
        const m = STATE.manifestations.find(item => item.id === n.manifestation_id);
        if (m) {
            tagSpan.innerHTML = `<span class="badge badge-primary">🎁 Manifestation : ${m.nom}</span>`;
        }
    }

    document.getElementById("note-view-body").innerText = n.contenu;
    
    if (hasWritePermission("notes")) {
        document.getElementById("note-view-actions").innerHTML = `
            <button class="btn btn-secondary" onclick="editNote('${n.id}')">Modifier</button>
            <button class="btn btn-danger" onclick="deleteNote('${n.id}')">Supprimer</button>
        `;
    } else {
        document.getElementById("note-view-actions").innerHTML = "";
    }

    // Ensure editor panel shows read mode
    document.getElementById("note-read-view").style.display = "flex";
    document.getElementById("note-edit-view").style.display = "none";
}

function createNewNote() {
    if (!hasWritePermission("notes")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    selectedNoteId = null;
    
    document.getElementById("edit-note-id").value = "";
    document.getElementById("edit-note-title").value = "";
    document.getElementById("edit-note-date").value = formatDate(new Date());
    document.getElementById("edit-note-content").value = "";
    document.getElementById("edit-note-manif").value = "";

    // Show edit layout
    document.getElementById("note-read-view").style.display = "none";
    document.getElementById("note-edit-view").style.display = "flex";
}

function editNote(id) {
    if (!hasWritePermission("notes")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const n = STATE.notes.find(item => item.id === id);
    if (!n) return;

    document.getElementById("edit-note-id").value = n.id;
    document.getElementById("edit-note-title").value = n.titre;
    document.getElementById("edit-note-date").value = n.date_reunion;
    document.getElementById("edit-note-content").value = n.contenu;
    document.getElementById("edit-note-manif").value = n.manifestation_id || "";

    document.getElementById("note-read-view").style.display = "none";
    document.getElementById("note-edit-view").style.display = "flex";
}

function cancelNoteEdit() {
    if (selectedNoteId) {
        selectNote(selectedNoteId);
    } else {
        document.getElementById("note-read-view").style.display = "flex";
        document.getElementById("note-edit-view").style.display = "none";
        document.getElementById("note-view-title").innerText = "Sélectionnez une note";
        document.getElementById("note-view-date").innerText = "";
        document.getElementById("note-view-tag").innerText = "";
        document.getElementById("note-view-body").innerText = "Sélectionnez ou créez une note pour commencer la rédaction.";
        document.getElementById("note-view-actions").innerHTML = "";
    }
}

function saveNote() {
    if (!hasWritePermission("notes")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("edit-note-id").value;
    const titre = document.getElementById("edit-note-title").value;
    const date_reunion = document.getElementById("edit-note-date").value;
    const contenu = document.getElementById("edit-note-content").value;
    const manifestation_id = document.getElementById("edit-note-manif").value;

    if (!titre || !date_reunion) {
        alert("Le titre et la date sont requis.");
        return;
    }

    const data = { titre, date_reunion, contenu, manifestation_id };

    if (isCloudDb()) {
        if (id) {
            db.collection("notes").doc(id).update(data)
                .then(() => {
                    selectedNoteId = id;
                    selectNote(id);
                })
                .catch(err => alert("Erreur: " + err));
        } else {
            db.collection("notes").add(data)
                .then(docRef => {
                    selectedNoteId = docRef.id;
                    selectNote(docRef.id);
                })
                .catch(err => alert("Erreur: " + err));
        }
    } else {
        if (id) {
            const idx = STATE.notes.findIndex(n => n.id === id);
            STATE.notes[idx] = { id, ...data };
            selectedNoteId = id;
        } else {
            const newId = "note-" + Date.now();
            STATE.notes.push({ id: newId, ...data });
            selectedNoteId = newId;
        }
        saveState();
        refreshAllViews();
        selectNote(selectedNoteId);
    }
}

function deleteNote(id) {
    if (!hasWritePermission("notes")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (!confirm("Voulez-vous vraiment supprimer cette note ?")) return;

    if (isCloudDb()) {
        db.collection("notes").doc(id).delete()
            .then(() => {
                selectedNoteId = null;
                cancelNoteEdit();
            })
            .catch(err => alert("Erreur: " + err));
    } else {
        STATE.notes = STATE.notes.filter(n => n.id !== id);
        saveState();
        selectedNoteId = null;
        cancelNoteEdit();
        renderNotesList();
    }
}

// ============================================================================
// --- 13. PROFESSIONAL INVOICES (FACTURATON GENERATOR) ---
// ============================================================================
function generateMembershipInvoice(adherentId) {
    const a = STATE.adherents.find(item => item.id === adherentId);
    if (!a) return;
    
    // Find or create membership transaction for billing info
    let tx = STATE.transactions.find(t => t.adherent_id === adherentId && t.categorie_id === "cat-1");
    if (!tx) {
        tx = {
            id: "tx-temp-" + Date.now(),
            date_transaction: a.date_adhesion,
            description: "Cotisation annuelle Foyer Rural",
            montant: getCotisationAmount(),
            quantite: 1,
            prix: getCotisationAmount(),
            paye: a.cotisation_a_jour
        };
    }
    
    buildAndShowInvoice(a, tx);
}

function generateInvoiceFromTransaction(txId) {
    const tx = STATE.transactions.find(item => item.id === txId);
    if (!tx) return;
    
    // Find linked member or create dummy customer info
    let customer = { nom: "Client", prenom: "Divers", email: "divers@foyer.rural", date_adhesion: tx.date_transaction };
    if (tx.adherent_id) {
        const a = STATE.adherents.find(item => item.id === tx.adherent_id);
        if (a) customer = a;
    }
    
    buildAndShowInvoice(customer, tx);
}

let currentInvoiceTx = null;
let currentInvoiceCustomer = null;

function getEmitterInfo() {
    const saved = localStorage.getItem("foyer_emitter_info");
    if (saved) {
        try {
            return JSON.parse(saved);
        } catch(e) {}
    }
    return STATE.emitterInfo || {
        nom: "Foyer Rural d'Esnoms au Val",
        status: "Association Loi 1901 à but non lucratif",
        adresse: "Place de la Mairie, 52190 Esnoms-au-Val",
        email: "foyer.rural.esnoms@gmail.com",
        phone: "03 25 XX XX XX",
        siret: "W521001234",
        iban: "FR76 XXXX XXXX XXXX XXXX XXXX XXX"
    };
}

function initEmitterSettings() {
    const info = getEmitterInfo();
    if (document.getElementById("emitter-name")) document.getElementById("emitter-name").value = info.nom || "";
    if (document.getElementById("emitter-status")) document.getElementById("emitter-status").value = info.status || "";
    if (document.getElementById("emitter-adresse")) document.getElementById("emitter-adresse").value = info.adresse || "";
    if (document.getElementById("emitter-email")) document.getElementById("emitter-email").value = info.email || "";
    if (document.getElementById("emitter-phone")) document.getElementById("emitter-phone").value = info.phone || "";
    if (document.getElementById("emitter-siret")) document.getElementById("emitter-siret").value = info.siret || "";
    if (document.getElementById("emitter-iban")) document.getElementById("emitter-iban").value = info.iban || "";
}

function saveInvoiceEmitterSettings(e) {
    e.preventDefault();
    const info = {
        nom: document.getElementById("emitter-name").value.trim(),
        status: document.getElementById("emitter-status").value.trim(),
        adresse: document.getElementById("emitter-adresse").value.trim(),
        email: document.getElementById("emitter-email").value.trim(),
        phone: document.getElementById("emitter-phone").value.trim(),
        siret: document.getElementById("emitter-siret").value.trim(),
        iban: document.getElementById("emitter-iban").value.trim()
    };

    STATE.emitterInfo = info;
    localStorage.setItem("foyer_emitter_info", JSON.stringify(info));

    if (isCloudDb()) {
        db.collection("settings").doc("emitter").set(info)
            .then(() => alert("Coordonnées de l'émetteur enregistrées avec succès !"))
            .catch(err => alert("Erreur d'enregistrement : " + err.message));
    } else {
        saveState();
        alert("Coordonnées de l'émetteur enregistrées avec succès !");
    }
}

function buildAndShowInvoice(customer, tx) {
    currentInvoiceTx = tx;
    currentInvoiceCustomer = customer;
    
    const invoiceNum = "FAC-" + new Date(tx.date_transaction).getFullYear() + "-" + String(Math.abs(tx.id.hashCode() % 10000)).padStart(4, '0');
    const invoiceDate = formatDateFrench(new Date(tx.date_transaction));
    const qty = tx.quantite || 1;
    const uPrice = Number(tx.prix || tx.montant || 0).toFixed(2);
    const totalAmount = Number(qty * uPrice).toFixed(2);
    
    const emitter = getEmitterInfo();
    const logoUrl = localStorage.getItem("foyer_logo_url") || 'logo.png';
    const isPaid = tx.paye;
    
    const invoiceHtml = `
        <div style="background: white; color: #0f172a; padding: 24px; border-radius: 8px; font-family: system-ui, -apple-system, sans-serif;">
            <!-- Header with Logo and Emitter Info -->
            <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 20px; border-bottom: 2px solid #4338ca; padding-bottom: 16px; margin-bottom: 20px;">
                <div style="display: flex; align-items: center; gap: 16px; flex: 1; min-width: 280px;">
                    <img src="${logoUrl}" alt="Logo" style="max-height: 65px; max-width: 130px; object-fit: contain;">
                    <div style="flex: 1; min-width: 0;">
                        <input type="text" id="invoice-edit-emitter-name" value="${emitter.nom}" placeholder="Nom de l'Association" style="font-size: 1.2rem; font-weight: 800; color: #4338ca; border: 1px dashed #cbd5e1; background: transparent; padding: 2px 4px; width: 100%; max-width: 320px; box-sizing: border-box;" />
                        <div>
                            <input type="text" id="invoice-edit-emitter-status" value="${emitter.status}" placeholder="Mention légale" style="font-size: 0.8rem; color: #475569; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; width: 100%; max-width: 300px; margin-top: 2px; box-sizing: border-box;" />
                        </div>
                        <div>
                            <input type="text" id="invoice-edit-emitter-adresse" value="${emitter.adresse}" placeholder="Adresse postale" style="font-size: 0.8rem; color: #475569; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; width: 100%; max-width: 300px; margin-top: 2px; box-sizing: border-box;" />
                        </div>
                        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                            <input type="text" id="invoice-edit-emitter-email" value="${emitter.email}" placeholder="Email" style="font-size: 0.8rem; color: #475569; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; width: 180px; margin-top: 2px;" />
                            <input type="text" id="invoice-edit-emitter-phone" value="${emitter.phone}" placeholder="Tél" style="font-size: 0.8rem; color: #475569; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; width: 110px; margin-top: 2px;" />
                        </div>
                    </div>
                </div>
                <div style="background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px 16px; border-radius: 8px; flex: 1; max-width: 360px; min-width: 270px; box-sizing: border-box; margin-left: auto;">
                    <h2 style="font-size: 1.25rem; font-weight: 800; color: #1e1b4b; margin: 0 0 8px 0; text-transform: uppercase; text-align: right;">FACTURE</h2>
                    <div style="font-size: 0.85rem; color: #1e293b; display: flex; flex-direction: column; gap: 6px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%;">
                            <strong style="color: #475569; white-space: nowrap;">N° Facture :</strong>
                            <input type="text" id="invoice-edit-num" value="${invoiceNum}" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; font-weight: 700; text-align: right; padding: 2px 4px; color: #0f172a; font-family: inherit;" />
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%;">
                            <strong style="color: #475569; white-space: nowrap;">Date d'émission :</strong>
                            <input type="text" id="invoice-edit-date" value="${invoiceDate}" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; font-weight: 600; text-align: right; padding: 2px 4px; color: #0f172a; font-family: inherit;" />
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%;">
                            <strong style="color: #475569; white-space: nowrap;">Exercice comptable :</strong>
                            <input type="text" id="invoice-edit-year" value="${STATE.currentPeriod || new Date().getFullYear()}" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; font-weight: 800; text-align: right; padding: 2px 4px; color: #4338ca; font-family: inherit;" />
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%; margin-top: 2px;">
                            <strong style="color: #475569; white-space: nowrap;">Statut :</strong>
                            <select id="invoice-edit-status" style="border: 1px dashed #cbd5e1; background: transparent; font-weight: 800; color: ${isPaid ? '#059669' : '#d97706'}; padding: 2px 4px; font-size: 0.82rem;">
                                <option value="PAYÉ" ${isPaid ? "selected" : ""}>PAYÉ</option>
                                <option value="EN ATTENTE DE PAIEMENT" ${!isPaid ? "selected" : ""}>EN ATTENTE DE PAIEMENT</option>
                            </select>
                        </div>
                    </div>
                </div>
            </div>
            
            <!-- Address Blocks -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 24px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px;">
                <div>
                    <h3 style="font-size: 0.72rem; text-transform: uppercase; color: #64748b; margin-bottom: 6px; font-weight: 700; letter-spacing: 0.5px;">Émetteur (Trésorerie)</h3>
                    <div style="font-size: 0.9rem; font-weight: 700; color: #0f172a;">${emitter.nom}</div>
                    <div style="font-size: 0.82rem; color: #475569; margin-top: 2px;">${emitter.adresse}</div>
                    <div style="font-size: 0.82rem; color: #475569;">Email : ${emitter.email} • Tél : ${emitter.phone}</div>
                    <div>
                        <input type="text" id="invoice-edit-emitter-siret" value="${emitter.siret}" placeholder="SIRET / RNA" style="border: 1px dashed #cbd5e1; background: transparent; font-size: 0.78rem; color: #64748b; margin-top: 2px; width: 220px;" />
                    </div>
                </div>
                <div>
                    <h3 style="font-size: 0.72rem; text-transform: uppercase; color: #64748b; margin-bottom: 6px; font-weight: 700; letter-spacing: 0.5px;">Facturé à (Client / Adhérent)</h3>
                    <div style="display: flex; gap: 4px; margin-bottom: 4px;">
                        <input type="text" id="invoice-edit-customer-prenom" value="${customer.prenom || ''}" placeholder="Prénom" style="border: 1px dashed #cbd5e1; background: transparent; padding: 2px 4px; font-weight: 700; font-family: inherit; font-size: 0.95rem; width: 110px;" />
                        <input type="text" id="invoice-edit-customer-nom" value="${customer.nom || ''}" placeholder="Nom" style="border: 1px dashed #cbd5e1; background: transparent; padding: 2px 4px; font-weight: 700; font-family: inherit; font-size: 0.95rem; width: 140px;" />
                    </div>
                    <div style="margin-bottom: 4px;">
                        <input type="text" id="invoice-edit-customer-email" value="${customer.email || ''}" placeholder="Adresse e-mail" style="border: 1px dashed #cbd5e1; background: transparent; padding: 2px 4px; font-family: inherit; font-size: 0.83rem; width: 230px;" />
                    </div>
                    <div style="font-size: 0.82rem; color: #475569; display: flex; align-items: center; gap: 4px; margin-top: 4px;">
                        <strong style="white-space: nowrap; color: #64748b;">Date d'adhésion :</strong>
                        <input type="text" id="invoice-edit-customer-date-adhesion" value="${customer.date_adhesion ? (customer.date_adhesion.includes('-') ? formatDateFrench(new Date(customer.date_adhesion)) : customer.date_adhesion) : ''}" placeholder="JJ/MM/AAAA ou YYYY-MM-DD" style="border: 1px dashed #cbd5e1; background: transparent; padding: 2px 4px; font-family: inherit; font-size: 0.82rem; width: 140px; color: #0f172a; font-weight: 600;" />
                    </div>
                </div>
            </div>
            
            <!-- Table: Prestation details -->
            <table style="width: 100%; margin-bottom: 24px; border-collapse: collapse; font-size: 0.85rem;">
                <thead>
                    <tr style="background-color: #f1f5f9; color: #334155; text-align: left;">
                        <th style="padding: 10px; border-bottom: 2px solid #cbd5e1;">Description de la Prestation / Produit</th>
                        <th style="text-align: center; width: 100px; padding: 10px; border-bottom: 2px solid #cbd5e1;">Quantité</th>
                        <th style="text-align: right; width: 130px; padding: 10px; border-bottom: 2px solid #cbd5e1;">Prix Unitaire (€)</th>
                        <th style="text-align: right; width: 130px; padding: 10px; border-bottom: 2px solid #cbd5e1;">Total H.T. (€)</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">
                            <input type="text" id="invoice-edit-desc" value="${tx.description}" style="border: 1px dashed #cbd5e1; background: transparent; padding: 6px; font-family: inherit; font-size: 0.9rem; width: 100%; font-weight: 500;" oninput="updateInvoiceTotalsRealTime()" />
                        </td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: center;">
                            <input type="number" id="invoice-edit-qty" value="${qty}" min="1" style="border: 1px dashed #cbd5e1; background: transparent; padding: 6px; font-family: inherit; font-size: 0.9rem; text-align: center; width: 70px; font-weight: 700;" oninput="updateInvoiceTotalsRealTime()" />
                        </td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: right;">
                            <input type="number" id="invoice-edit-price" value="${uPrice}" min="0" step="0.01" style="border: 1px dashed #cbd5e1; background: transparent; padding: 6px; font-family: inherit; font-size: 0.9rem; text-align: right; width: 95px; font-weight: 700;" oninput="updateInvoiceTotalsRealTime()" />
                        </td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700; color: #0f172a;" id="invoice-total-ht-cell">
                            ${totalAmount} €
                        </td>
                    </tr>
                </tbody>
            </table>
            
            <!-- Totals Box -->
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 28px;">
                <div style="flex: 1; max-width: 480px; font-size: 0.82rem; color: #475569; margin-right: 20px;">
                    <div style="font-weight: 700; color: #1e1b4b; margin-bottom: 4px;">Règlement par virement bancaire :</div>
                    <textarea id="invoice-edit-emitter-iban" rows="2" placeholder="IBAN & BIC" style="border: 1px dashed #cbd5e1; background: transparent; padding: 4px 6px; font-size: 0.82rem; width: 100%; font-family: monospace; line-height: 1.4; resize: vertical; box-sizing: border-box;">${emitter.iban}</textarea>
                </div>
                <table style="width: 240px; border-collapse: collapse; font-size: 0.85rem;">
                    <tr>
                        <td style="text-align: left; font-weight: 600; padding: 6px 10px; color: #475569;">Total H.T.</td>
                        <td style="text-align: right; padding: 6px 10px; font-weight: 600; color: #0f172a;" id="invoice-total-net-ht-cell">${totalAmount} €</td>
                    </tr>
                    <tr>
                        <td style="text-align: left; font-weight: 600; padding: 6px 10px; color: #475569;">TVA (Non applicable)</td>
                        <td style="text-align: right; padding: 6px 10px; color: #64748b;">0.00 €</td>
                    </tr>
                    <tr style="border-top: 2px solid #4338ca; font-weight: 800; color: #0f172a; font-size: 0.95rem;">
                        <td style="text-align: left; padding: 8px 10px;">TOTAL TTC</td>
                        <td style="text-align: right; padding: 8px 10px; color: #4338ca;" id="invoice-total-net-ttc-cell">${totalAmount} €</td>
                    </tr>
                </table>
            </div>
            
            <!-- Footer -->
            <div style="border-top: 1px solid #e2e8f0; padding-top: 14px; text-align: center; font-size: 0.75rem; color: #64748b;">
                <div>TVA non applicable, art. 293 B du CGI. Association à but non lucratif.</div>
                <div style="margin-top: 4px;">Merci pour votre soutien et votre confiance envers le Foyer Rural !</div>
            </div>
        </div>
    `;
    
    document.getElementById("invoice-modal-content").innerHTML = invoiceHtml;
    openModal("modal-invoice");
}

function updateInvoiceTotalsRealTime() {
    const qtyInput = document.getElementById("invoice-edit-qty");
    const priceInput = document.getElementById("invoice-edit-price");
    
    const qty = qtyInput ? (Number(qtyInput.value) || 1) : 1;
    const price = priceInput ? (Number(priceInput.value) || 0) : 0;
    const total = (qty * price).toFixed(2);
    
    const cellHT = document.getElementById("invoice-total-ht-cell");
    if (cellHT) cellHT.innerText = total + " €";
    
    const netHT = document.getElementById("invoice-total-net-ht-cell");
    if (netHT) netHT.innerText = total + " €";
    
    const netTTC = document.getElementById("invoice-total-net-ttc-cell");
    if (netTTC) netTTC.innerText = total + " €";
}

function saveInvoiceEdits() {
    if (!hasWritePermission("comptabilite")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (!currentInvoiceTx) return;
    
    const prenomInput = document.getElementById("invoice-edit-customer-prenom");
    const nomInput = document.getElementById("invoice-edit-customer-nom");
    const emailInput = document.getElementById("invoice-edit-customer-email");
    
    const prenom = prenomInput ? prenomInput.value.trim() : "";
    const nom = nomInput ? nomInput.value.trim() : "";
    const email = emailInput ? emailInput.value.trim() : "";
    
    const descInput = document.getElementById("invoice-edit-desc");
    const qtyInput = document.getElementById("invoice-edit-qty");
    const priceInput = document.getElementById("invoice-edit-price");
    
    const desc = descInput ? descInput.value.trim() : currentInvoiceTx.description;
    const qty = qtyInput ? (Number(qtyInput.value) || 1) : 1;
    const price = priceInput ? (Number(priceInput.value) || 0) : 0;
    const total = qty * price;

    const statusSelect = document.getElementById("invoice-edit-status");
    const isPaid = statusSelect ? statusSelect.value === "PAYÉ" : currentInvoiceTx.paye;
    
    // Save Emitter info if edited on invoice
    const eName = document.getElementById("invoice-edit-emitter-name");
    if (eName) {
        const info = {
            nom: eName.value.trim(),
            status: document.getElementById("invoice-edit-emitter-status") ? document.getElementById("invoice-edit-emitter-status").value.trim() : "",
            adresse: document.getElementById("invoice-edit-emitter-adresse") ? document.getElementById("invoice-edit-emitter-adresse").value.trim() : "",
            email: document.getElementById("invoice-edit-emitter-email") ? document.getElementById("invoice-edit-emitter-email").value.trim() : "",
            phone: document.getElementById("invoice-edit-emitter-phone") ? document.getElementById("invoice-edit-emitter-phone").value.trim() : "",
            siret: document.getElementById("invoice-edit-emitter-siret") ? document.getElementById("invoice-edit-emitter-siret").value.trim() : "",
            iban: document.getElementById("invoice-edit-emitter-iban") ? document.getElementById("invoice-edit-emitter-iban").value.trim() : ""
        };
        STATE.emitterInfo = info;
        localStorage.setItem("foyer_emitter_info", JSON.stringify(info));
        if (isCloudDb()) {
            db.collection("settings").doc("emitter").set(info).catch(err => console.error(err));
        }
    }
    
    const dateAdhInput = document.getElementById("invoice-edit-customer-date-adhesion");
    const dateAdh = dateAdhInput ? dateAdhInput.value.trim() : "";
    if (currentInvoiceCustomer) {
        currentInvoiceCustomer.date_adhesion = dateAdh;
    }

    // 1. Update customer if linked to adherent
    if (currentInvoiceTx.adherent_id) {
        const a = STATE.adherents.find(item => item.id === currentInvoiceTx.adherent_id);
        if (a) {
            a.prenom = prenom;
            a.nom = nom;
            a.email = email;
            if (dateAdh) a.date_adhesion = dateAdh;
            
            if (isCloudDb()) {
                db.collection("adherents").doc(a.id).set(a).catch(err => console.error(err));
            }
        }
    }
    
    // 2. Update transaction
    if (currentInvoiceTx.id.startsWith("tx-temp-")) {
        currentInvoiceTx.id = "tx-" + Date.now();
        currentInvoiceTx.description = desc;
        currentInvoiceTx.quantite = qty;
        currentInvoiceTx.prix = price;
        currentInvoiceTx.montant = total;
        currentInvoiceTx.paye = isPaid;
        STATE.transactions.push(currentInvoiceTx);
        
        if (isCloudDb()) {
            db.collection("transactions").doc(currentInvoiceTx.id).set(currentInvoiceTx).catch(err => console.error(err));
        }
    } else {
        const tx = STATE.transactions.find(t => t.id === currentInvoiceTx.id);
        if (tx) {
            tx.description = desc;
            tx.quantite = qty;
            tx.prix = price;
            tx.montant = total;
            tx.paye = isPaid;
            
            if (isCloudDb()) {
                db.collection("transactions").doc(tx.id).set(tx).catch(err => console.error(err));
            }
        }
    }
    
    if (dbMode === 'local') {
        saveState();
    }
    
    closeModal("modal-invoice");
    refreshAllViews();
    alert("Facture et transaction associées enregistrées avec succès !");
}

function generatePDFFromElement(elementId, filename, callback) {
    const el = document.getElementById(elementId);
    if (!el) {
        if (callback) callback(false);
        return;
    }

    if (typeof html2pdf !== 'undefined') {
        const opt = {
            margin:       [8, 8, 8, 8],
            filename:     filename,
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { scale: 2, useCORS: true, logging: false },
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };
        html2pdf().set(opt).from(el).save().then(() => {
            if (callback) callback(true);
        }).catch(err => {
            console.error("html2pdf error:", err);
            window.print();
            if (callback) callback(false);
        });
    } else {
        window.print();
        if (callback) callback(false);
    }
}

function sendInvoiceByEmail() {
    const prenomInput = document.getElementById("invoice-edit-customer-prenom");
    const nomInput = document.getElementById("invoice-edit-customer-nom");
    const emailInput = document.getElementById("invoice-edit-customer-email");
    const numInput = document.getElementById("invoice-edit-num");
    const yearInput = document.getElementById("invoice-edit-year");
    
    const prenom = prenomInput ? prenomInput.value.trim() : (currentInvoiceCustomer ? currentInvoiceCustomer.prenom || '' : '');
    const nom = nomInput ? nomInput.value.trim() : (currentInvoiceCustomer ? currentInvoiceCustomer.nom || '' : '');
    const email = emailInput ? emailInput.value.trim() : (currentInvoiceCustomer ? currentInvoiceCustomer.email || '' : '');
    const invNum = numInput ? numInput.value.trim() : "FAC-COMMERCIAL";
    const year = yearInput ? yearInput.value.trim() : new Date().getFullYear();
    const fullName = `${prenom} ${nom}`.trim() || "Client";
    
    const filename = `Facture_${invNum}.pdf`;

    generatePDFFromElement("invoice-modal-content", filename, () => {
        const subject = encodeURIComponent(`Facture N° ${invNum} (Exercice ${year}) - Foyer Rural d'Esnoms au Val`);
        const bodyText = `Bonjour ${fullName},\n\nVeuillez trouver ci-joint votre facture N° ${invNum} concernant le Foyer Rural d'Esnoms au Val.\n\nNOTE IMPORTANTE : Le fichier PDF "${filename}" vient d'être téléchargé sur votre appareil. Pensez à l'attacher à cet e-mail avant d'envoyer.\n\nCordialement,\nLe Foyer Rural d'Esnoms au Val`;
        const body = encodeURIComponent(bodyText);
        
        const mailtoUrl = `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
        
        window.location.href = mailtoUrl;

        alert(`Le fichier PDF '${filename}' a été généré et téléchargé.\n\nVotre messagerie par défaut s'ouvre avec l'adresse (${email || 'à compléter'}) et le sujet préremplis.\n\nN'oubliez pas de joindre le fichier PDF téléchargé à votre e-mail !`);
    });
}

function sendPartnerInvoiceByEmail() {
    const assocNomInput = document.getElementById("partner-inv-edit-assoc-nom");
    const assocEmailInput = document.getElementById("partner-inv-edit-assoc-email");
    const refInput = document.getElementById("partner-inv-edit-ref");
    const doctypeInput = document.getElementById("partner-inv-edit-doctype");

    const assocNom = assocNomInput ? assocNomInput.value.trim() : "Association Partenaire";
    const assocEmail = assocEmailInput ? assocEmailInput.value.trim() : "";
    const ref = refInput ? refInput.value.trim() : "FAC-INTER";
    const doctype = doctypeInput ? doctypeInput.value.trim() : "DÉCOMPTE OFFICIEL INTER-ASSOCIATIONS";

    const filename = `Decompte_Inter_Association_${ref}.pdf`;

    generatePDFFromElement("partner-invoice-printable-content", filename, () => {
        const subject = encodeURIComponent(`${doctype} (${ref}) - Foyer Rural d'Esnoms au Val`);
        const bodyText = `Bonjour,\n\nVeuillez trouver ci-joint le décompte officiel / attestation inter-association (${ref}) concernant l'association ${assocNom}.\n\nNOTE IMPORTANTE : Le fichier PDF "${filename}" vient d'être téléchargé sur votre appareil. Pensez à l'attacher à cet e-mail avant d'envoyer.\n\nCordialement,\nLe Foyer Rural d'Esnoms au Val`;
        const body = encodeURIComponent(bodyText);

        const mailtoUrl = `mailto:${encodeURIComponent(assocEmail)}?subject=${subject}&body=${body}`;

        window.location.href = mailtoUrl;

        alert(`Le fichier PDF '${filename}' a été généré et téléchargé.\n\nVotre messagerie par défaut s'ouvre avec l'adresse destinataire (${assocEmail || 'à compléter'}) et le sujet préremplis.\n\nN'oubliez pas de joindre le fichier PDF téléchargé à votre e-mail !`);
    });
}

// Simple hash generator for invoice auto-numbering
String.prototype.hashCode = function() {
  var hash = 0, i, chr;
  if (this.length === 0) return hash;
  for (i = 0; i < this.length; i++) {
    chr   = this.charCodeAt(i);
    hash  = ((hash << 5) - hash) + chr;
    hash |= 0;
  }
  return hash;
};

// ============================================================================
// --- 14. SETTINGS & FIREBASE CONFIGURATION & BACKUP ---
// ============================================================================
function exportDatabase() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(STATE));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href",     dataStr);
    downloadAnchor.setAttribute("download", `foyer_rural_db_sauvegarde_${formatDate(new Date())}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
}

function importDatabase(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const imported = JSON.parse(e.target.result);
            if (imported.adherents && imported.transactions && imported.produits) {
                if (isCloudDb()) {
                    // Perform sequential cloud sets
                    alert("Importation vers Firebase initiée. Les collections locales vont écraser Cloud Firestore.");
                    performFullFirebaseImport(imported);
                } else {
                    STATE = { ...STATE, ...imported };
                    saveState();
                    refreshAllViews();
                    alert("Base de données restaurée avec succès !");
                }
            } else {
                alert("Le fichier de sauvegarde est invalide.");
            }
        } catch (err) {
            alert("Erreur de lecture du fichier JSON: " + err);
        }
    };
    reader.readAsText(file);
}

function resetDatabaseWithDemo() {
    if (confirm("Voulez-vous réinitialiser toute la base de données avec les données de démonstration ? Cela écrasera vos modifications actuelles.")) {
        if (isCloudDb()) {
            performFullFirebaseImport(null); // Seeds cloud
        } else {
            seedDemoData();
            alert("Données de démonstration chargées.");
        }
    }
}

function saveSupabaseConfig(e) {
    if (e && e.preventDefault) e.preventDefault();
    const url = (document.getElementById("sb-url") ? document.getElementById("sb-url").value.trim() : "") || DEFAULT_SUPABASE_CONFIG.url;
    const anonKey = (document.getElementById("sb-anonKey") ? document.getElementById("sb-anonKey").value.trim() : "") || DEFAULT_SUPABASE_CONFIG.anonKey;
    const projectRef = (document.getElementById("sb-projectRef") ? document.getElementById("sb-projectRef").value.trim() : "") || DEFAULT_SUPABASE_CONFIG.projectRef;
    const enabled = document.getElementById("sb-enabled") ? document.getElementById("sb-enabled").checked : true;
    
    const config = { url, anonKey, projectRef };
    localStorage.setItem("foyer_supabase_config", JSON.stringify(config));
    localStorage.setItem("foyer_supabase_enabled", enabled ? "true" : "false");
    
    STATE.supabaseConfig = config;
    STATE.supabaseEnabled = enabled;

    alert("Configuration Supabase enregistrée !");
    
    if (enabled) {
        connectSupabase();
    } else {
        connectLocal();
    }
}

async function migrateLocalToSupabase() {
    if (!window.supabaseClient) {
        alert("Veuillez d'abord activer et connecter Supabase.");
        return;
    }
    
    if (!confirm("Voulez-vous synchroniser et envoyer toutes vos données locales vers Supabase Cloud ?")) {
        return;
    }
    
    try {
        const collections = [
            'categories', 'manifestations', 'adherents', 'produits', 'investissements',
            'sharedEquipments', 'partnerAssociations', 'transactions', 'reservations',
            'notes', 'feteRuraleStands', 'feteRuraleReceipts', 'feteRuraleExpenses',
            'feteRuralePartners', 'profiles', 'evolutionNotes'
        ];
        if (salleStorageMode === 'table') {
            collections.push('salleReservations');
        }
        
        let totalSynced = 0;
        for (const col of collections) {
            const tbl = getTableName(col);
            const items = STATE[col] || [];
            if (items.length > 0) {
                for (const item of items) {
                    const payload = sanitizeForPostgres(tbl, { ...item });
                    await window.supabaseClient.from(tbl).upsert(payload);
                    totalSynced++;
                }
            }
        }
        if (salleStorageMode !== 'table' && Array.isArray(STATE.salleReservations) && STATE.salleReservations.length > 0) {
            await db.collection("settings").doc("salle_reservations").set({ items: STATE.salleReservations });
            totalSynced += STATE.salleReservations.length;
        }
        if (Array.isArray(STATE.factures) && STATE.factures.length > 0) {
            await db.collection("settings").doc("factures").set({ items: STATE.factures });
            totalSynced += STATE.factures.length;
        }
        alert(`Synchronisation vers Supabase réussie ! ${totalSynced} éléments synchronisés.`);
        refreshAllViews();
    } catch (err) {
        console.error("Migration error:", err);
        alert("Erreur lors de la synchronisation vers Supabase : " + err.message);
    }
}

async function syncFromSupabase() {
    if (!window.supabaseClient) {
        alert("Supabase n'est pas initialisé.");
        return;
    }
    try {
        const collections = [
            'categories', 'manifestations', 'adherents', 'produits', 'investissements',
            'sharedEquipments', 'partnerAssociations', 'transactions', 'reservations',
            'notes', 'feteRuraleStands', 'feteRuraleReceipts', 'feteRuraleExpenses',
            'feteRuralePartners', 'profiles', 'evolutionNotes'
        ];
        
        for (const col of collections) {
            const tbl = getTableName(col);
            const { data, error } = await window.supabaseClient.from(tbl).select('*');
            if (!error && data) {
                STATE[col] = data;
            }
        }
        await syncSalleReservationsFromSupabaseOnce();
        if (typeof syncFacturesFromSupabaseOnce === "function") {
            await syncFacturesFromSupabaseOnce();
        }
        alert("Données rechargées avec succès depuis Supabase !");
        refreshAllViews();
    } catch (err) {
        alert("Erreur de rechargement : " + err.message);
    }
}

function saveFirebaseConfig(e) {
    e.preventDefault();
    const apiKey = document.getElementById("fb-apiKey").value;
    const projectId = document.getElementById("fb-projectId").value;
    const appId = document.getElementById("fb-appId").value;
    const enabled = document.getElementById("fb-enabled").checked;
    
    const config = { apiKey, projectId, appId, authDomain: `${projectId}.firebaseapp.com` };
    
    localStorage.setItem("foyer_firebase_config", JSON.stringify(config));
    localStorage.setItem("foyer_firebase_enabled", enabled ? "true" : "false");
    
    STATE.firebaseConfig = config;
    STATE.firebaseEnabled = enabled;

    alert("Configuration Firebase enregistrée !");
    
    // Reboot database connection mode
    if (enabled) {
        connectFirebase();
    } else {
        connectLocal();
    }
}

// Push local browser data to cloud database
function migrateLocalToFirebase() {
    if (!STATE.firebaseConfig || !isCloudDb()) {
        alert("Veuillez d'abord configurer et activer la synchronisation Firebase.");
        return;
    }
    
    if (confirm("Voulez-vous pousser toutes vos données locales actuelles vers Firebase Firestore ? Les données existantes sur Firestore seront écrasées.")) {
        performFullFirebaseImport(STATE);
    }
}

// Helper to push a complete state into firestore (creates or resets firestore database)
function performFullFirebaseImport(dataToImport) {
    const data = dataToImport || getDemoDataStateObj(); // If null, seeds demo data
    
    const collections = [
        'adherents', 'transactions', 'categories', 'manifestations', 
        'investissements', 'produits', 'reservations', 'notes',
        'feteRuraleStands', 'feteRuraleReceipts', 'feteRuraleExpenses', 'feteRuralePartners'
    ];
    
    let promises = [];
    
    // Clear and upload helper
    collections.forEach(col => {
        // Fetch existing docs to delete them first
        const p = db.collection(col).get().then(snapshot => {
            let batch = db.batch();
            snapshot.forEach(doc => {
                batch.delete(doc.ref);
            });
            return batch.commit();
        }).then(() => {
            // Write new docs
            let batch = db.batch();
            const items = data[col] || [];
            items.forEach(item => {
                const docId = item.id;
                const uploadItem = { ...item };
                delete uploadItem.id; // Doc id is mapped as key
                
                const ref = db.collection(col).doc(docId);
                batch.set(ref, uploadItem);
            });
            return batch.commit();
        });
        promises.push(p);
    });

    Promise.all(promises).then(() => {
        alert("Migration terminée avec succès sur Firebase Firestore !");
        refreshAllViews();
    }).catch(err => {
        console.error("Migration error:", err);
        alert("Erreur lors de la migration Cloud: " + err);
    });
}

// Mock seed helper for cloud imports
function getDemoDataStateObj() {
    const tempState = {};
    // Seed standard datasets
    tempState.categories = [...DEFAULT_CATEGORIES];
    tempState.adherents = [
        { id: "adh-1", nom: "Dupont", prenom: "Jean", email: "jean.dupont@gmail.com", date_adhesion: "2025-01-15", cotisation_a_jour: true, numero_adherent: "ADH-2025-0001", gestanet_periods: ["2024-2025", "2025-2026"] },
        { id: "adh-2", nom: "Curie", prenom: "Marie", email: "marie.curie@science.fr", date_adhesion: "2025-02-10", cotisation_a_jour: true, numero_adherent: "ADH-2025-0002", gestanet_periods: ["2025-2026"] },
        { id: "adh-3", nom: "Martin", prenom: "Pierre", email: "pierre.martin@outlook.com", date_adhesion: "2024-09-01", cotisation_a_jour: false, numero_adherent: "ADH-2024-0012", gestanet_periods: [] },
        { id: "adh-4", nom: "Bernard", prenom: "Sophie", email: "sophie.b@gmail.com", date_adhesion: "2025-03-05", cotisation_a_jour: true, numero_adherent: "ADH-2025-0003", gestanet_periods: ["2025-2026"] }
    ];
    tempState.manifestations = [
        { id: "man-1", nom: "Loto Annuel du Foyer", date_debut: "2026-03-14", date_fin: "2026-03-14", lieu: "Salle des fêtes du village" },
        { id: "man-2", nom: "Tournoi Tennis d'Été", date_debut: "2026-07-15", date_fin: "2026-07-18", lieu: "Courts municipaux" },
        { id: "man-3", nom: "Fête de la Musique 2026", date_debut: "2026-06-21", date_fin: "2026-06-22", lieu: "Place de la Mairie" },
        { id: "man-fete-rurale", nom: "Fête Rurale", date_debut: "2026-08-15", date_fin: "2026-08-16", lieu: "Place du Village", special: true }
    ];
    tempState.produits = [
        { id: "prod-1", nom_boisson: "Coca-Cola 33cl", quantite_stock: 120, seuil_alerte: 30, prix: 1.50 },
        { id: "prod-2", nom_boisson: "Bière Locale Blonde 25cl", quantite_stock: 18, seuil_alerte: 40, prix: 2.50 },
        { id: "prod-3", nom_boisson: "Jus d'Orange Bio 1L", quantite_stock: 8, seuil_alerte: 10, prix: 3.00 },
        { id: "prod-4", nom_boisson: "Eau Minérale 50cl", quantite_stock: 180, seuil_alerte: 40, prix: 1.00 }
    ];
    tempState.investissements = [
        { id: "inv-1", libelle: "Tondeuse Gazon Auto", date_acquisition: "2024-05-10", montant_achat: 1500.00, duree_amortissement_ans: 5, etat: "Neuf" },
        { id: "inv-2", libelle: "Réfrigérateur Buvette", date_acquisition: "2025-11-20", montant_achat: 450.00, duree_amortissement_ans: 3, etat: "Occasion" }
    ];

    // Seed Fête Rurale Specific Data
    tempState.feteRuraleStands = [
        { id: "fete-stand-1", nom: "Buvette Principale", fond_de_caisse: 200.00 },
        { id: "fete-stand-2", nom: "Stand Restauration (Galettes/Crêpes)", fond_de_caisse: 150.00 },
        { id: "fete-stand-3", nom: "Pêche aux canards", fond_de_caisse: 50.00 },
        { id: "fete-stand-4", nom: "Tombola", fond_de_caisse: 100.00 }
    ];

    tempState.feteRuraleReceipts = [
        { id: "fete-rec-1", stand_id: "fete-stand-1", date: "2026-08-15", montant: 450.00, comment: "Relève caisse après-midi", transaction_id: "tx-fete-r-1" },
        { id: "fete-rec-2", stand_id: "fete-stand-1", date: "2026-08-15", montant: 620.00, comment: "Relève fin de journée", transaction_id: "tx-fete-r-2" },
        { id: "fete-rec-3", stand_id: "fete-stand-2", date: "2026-08-15", montant: 380.00, comment: "Caisse restauration samedi", transaction_id: "tx-fete-r-3" },
        { id: "fete-rec-4", stand_id: "fete-stand-4", date: "2026-08-15", montant: 290.00, comment: "Vente enveloppes et tickets", transaction_id: "tx-fete-r-4" }
    ];

    tempState.feteRuraleExpenses = [
        { id: "fete-exp-1", description: "Achat viande et pain (charcuterie locale)", date: "2026-08-14", montant: 320.00, paye: true, moyen_payement: "Carte Bancaire", paye_a: "Boucherie Martin", categorie: "buffet", commentaire: "Facture payée par carte par le trésorier", scan: "", transaction_id: "tx-fete-e-1" },
        { id: "fete-exp-2", description: "Prestation groupe de musique folklorique", date: "2026-08-15", montant: 450.00, paye: true, moyen_payement: "Virement", paye_a: "Association MusicArmor", categorie: "animation", commentaire: "Contrat d'engagement artistique", scan: "", transaction_id: "tx-fete-e-2" }
    ];

    tempState.feteRuralePartners = [
        { id: "fete-part-1", entreprise: "Boulangerie du Centre", contact: "M. Lefèvre", suivi_par: "Jean Dupont", paye: true, moyen_payement: "Espèces", montant_sponsoring: 100.00, logo: "", transaction_id: "tx-fete-p-1" },
        { id: "fete-part-2", entreprise: "Garage de l'Ouest", contact: "Mme. Renard", suivi_par: "Marie Curie", paye: false, moyen_payement: "Virement", montant_sponsoring: 150.00, logo: "", transaction_id: "" }
    ];

    tempState.transactions = [
        { id: "tx-1", date_transaction: "2026-01-15", description: "Cotisation annuelle Jean Dupont", type_flux: "Recette", montant: 20.00, quantite: 1, prix: 20.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-1", adherent_id: "adh-1", manifestation_id: "", investissement_id: "", produit_id: "" },
        { id: "tx-2", date_transaction: "2026-01-16", description: "Cotisation annuelle Marie Curie", type_flux: "Recette", montant: 20.00, quantite: 1, prix: 20.00, paye: true, moyen_payement: "Chèque", categorie_id: "cat-1", adherent_id: "adh-2", manifestation_id: "", investissement_id: "", produit_id: "" },
        { id: "tx-3", date_transaction: "2026-03-14", description: "Ventes Entrées Loto 2026", type_flux: "Recette", montant: 1450.00, quantite: 290, prix: 5.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-13", adherent_id: "", manifestation_id: "man-1", investissement_id: "", produit_id: "" },
        { id: "tx-4", date_transaction: "2026-03-14", description: "Ventes Buvette Loto 2026", type_flux: "Recette", montant: 820.00, quantite: 1, prix: 820.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-1", investissement_id: "", produit_id: "" },
        { id: "tx-5", date_transaction: "2026-03-12", description: "Achat boissons Métro pour Loto", type_flux: "Dépense", montant: 320.00, quantite: 1, prix: 320.00, paye: true, moyen_payement: "Carte Bancaire", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-1", investissement_id: "", produit_id: "" },
        { id: "tx-6", date_transaction: "2026-03-13", description: "Location de la sonorisation Loto", type_flux: "Dépense", montant: 150.00, quantite: 1, prix: 150.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-12", adherent_id: "", manifestation_id: "man-1", investissement_id: "", produit_id: "" },
        { id: "tx-7", date_transaction: "2026-04-10", description: "Subvention communale annuelle", type_flux: "Recette", montant: 2500.00, quantite: 1, prix: 2500.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-2", adherent_id: "", manifestation_id: "", investissement_id: "", produit_id: "" },
        { id: "tx-8", date_transaction: "2026-05-15", description: "Achat engrais pour court de tennis", type_flux: "Dépense", montant: 85.00, quantite: 2, prix: 42.50, paye: true, moyen_payement: "Carte Bancaire", categorie_id: "cat-5", adherent_id: "", manifestation_id: "", investissement_id: "", produit_id: "" },
        { id: "tx-9", date_transaction: "2026-02-10", description: "Achat Réfrigérateur Réserve", type_flux: "Dépense", montant: 450.00, quantite: 1, prix: 450.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-8", adherent_id: "", manifestation_id: "", investissement_id: "inv-2", produit_id: "" },
        
        // Synced Fête Rurale Transactions
        { id: "tx-fete-r-1", date_transaction: "2026-08-15", description: "[Stand: Buvette Principale] Relève caisse après-midi", type_flux: "Recette", montant: 450.00, quantite: 1, prix: 450.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        { id: "tx-fete-r-2", date_transaction: "2026-08-15", description: "[Stand: Buvette Principale] Relève fin de journée", type_flux: "Recette", montant: 620.00, quantite: 1, prix: 620.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        { id: "tx-fete-r-3", date_transaction: "2026-08-15", description: "[Stand: Stand Restauration (Galettes/Crêpes)] Caisse restauration samedi", type_flux: "Recette", montant: 380.00, quantite: 1, prix: 380.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        { id: "tx-fete-r-4", date_transaction: "2026-08-15", description: "[Stand: Tombola] Vente enveloppes et tickets", type_flux: "Recette", montant: 290.00, quantite: 1, prix: 290.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-13", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        
        { id: "tx-fete-e-1", date_transaction: "2026-08-14", description: "[Dépense Fête] Achat viande et pain (charcuterie locale)", type_flux: "Dépense", montant: 320.00, quantite: 1, prix: 320.00, paye: true, moyen_payement: "Carte Bancaire", categorie_id: "cat-11", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        { id: "tx-fete-e-2", date_transaction: "2026-08-15", description: "[Dépense Fête] Prestation groupe de musique folklorique", type_flux: "Dépense", montant: 450.00, quantite: 1, prix: 450.00, paye: true, moyen_payement: "Virement", categorie_id: "cat-12", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" },
        
        { id: "tx-fete-p-1", date_transaction: "2026-08-12", description: "[Partenaire Fête] Boulangerie du Centre (Sponsoring)", type_flux: "Recette", montant: 100.00, quantite: 1, prix: 100.00, paye: true, moyen_payement: "Espèces", categorie_id: "cat-3", adherent_id: "", manifestation_id: "man-fete-rurale", investissement_id: "", produit_id: "" }
    ];
    
    const mon = getMonday(new Date());
    tempState.reservations = [
        { id: "res-1", date: formatDate(addDays(mon, 0)), hour: "14", adherent_id: "adh-1" },
        { id: "res-2", date: formatDate(addDays(mon, 2)), hour: "17", adherent_id: "adh-2" },
        { id: "res-3", date: formatDate(addDays(mon, 4)), hour: "10", adherent_id: "adh-4" }
    ];
    tempState.notes = [
        { id: "note-1", date_reunion: "2026-01-20", titre: "Assemblée Générale Annuelle", contenu: "Ordre du jour :\n1. Rapport moral du président.\n2. Bilan financier 2025 approuvé à l'unanimité.\n3. Projets 2026 : Achat tondeuse, loto en Mars, tournoi tennis en Juillet.\n4. Renouvellement des cotisations fixé à 20€ par membre.\n\nSecrétaire de séance : Marie Curie.", manifestation_id: "" },
        { id: "note-2", date_reunion: "2026-03-02", titre: "Préparation du Loto Annuel", contenu: "Décisions prises :\n- Ouverture des portes à 18h00, début des parties à 19h30.\n- Buvette gérée par Sophie et Jean. Commande de boissons chez Métro.\n- Lots principaux : Vélo électrique, Robot de cuisine, Bons d'achats.\n- Publicité : Affiches posées dans les commerces locaux.\n\nManifestation liée : Loto Annuel du Foyer.", manifestation_id: "man-1" }
    ];
    
    return tempState;
}

// ============================================================================
// --- 15. SELECT DROPDOWNS POPULATION ---
// ============================================================================
function populateSelectOptions(selectedManifId = null) {
    updateTransactionCategoriesDropdown();

    // 2. Transaction form links
    const txAdherent = document.getElementById("transaction-adherent");
    if (txAdherent) {
        txAdherent.innerHTML = `<option value="">-- Aucun --</option>`;
        STATE.adherents.forEach(a => {
            txAdherent.innerHTML += `<option value="${a.id}">👤 Adhérent: ${a.prenom} ${a.nom}</option>`;
        });
    }

    const txManif = document.getElementById("transaction-manifestation");
    if (txManif) {
        const currentVal = selectedManifId !== null ? selectedManifId : txManif.value;
        txManif.innerHTML = `<option value="">-- Aucun --</option>`;

        // Filter manifestations to ONLY show those belonging to the current active period
        const periodManifs = STATE.manifestations.filter(m => {
            if (currentVal && m.id === currentVal) return true; // Keep currently selected item when editing
            if (!m.date_debut) return true;
            return isDateInPeriod(m.date_debut, STATE.currentPeriod);
        });

        periodManifs.forEach(m => {
            txManif.innerHTML += `<option value="${m.id}">🎁 Événement: ${m.nom}</option>`;
        });

        if (currentVal) {
            txManif.value = currentVal;
        }
    }

    const txInvest = document.getElementById("transaction-investissement");
    if (txInvest) {
        txInvest.innerHTML = `<option value="">-- Aucun --</option>`;
        STATE.investissements.forEach(inv => {
            txInvest.innerHTML += `<option value="${inv.id}">🔧 Invest: ${inv.libelle}</option>`;
        });
    }

    const txProd = document.getElementById("transaction-produit");
    if (txProd) {
        txProd.innerHTML = `<option value="">-- Aucun --</option>`;
        STATE.produits.forEach(p => {
            txProd.innerHTML += `<option value="${p.id}">🍺 Boisson: ${p.nom_boisson}</option>`;
        });
    }

    const txEquip = document.getElementById("transaction-equipement");
    if (txEquip) {
        txEquip.innerHTML = `<option value="">-- Aucun (Comptabilité générale) --</option>`;
        (STATE.sharedEquipments || []).forEach(eq => {
            txEquip.innerHTML += `<option value="${eq.id}">🎪 Équipement: ${eq.nom}</option>`;
        });
    }

    const feteExpEquip = document.getElementById("fete-expense-equipement");
    if (feteExpEquip) {
        feteExpEquip.innerHTML = `<option value="">-- Aucun (Manifestation seule) --</option>`;
        (STATE.sharedEquipments || []).forEach(eq => {
            feteExpEquip.innerHTML += `<option value="${eq.id}">🎪 Équipement: ${eq.nom}</option>`;
        });
    }

    // 3. Filter dropdowns in Accounting list
    const filterCat = document.getElementById("filter-categorie");
    if (filterCat) {
        filterCat.innerHTML = `<option value="all">Toutes les catégories</option>`;
        const types = ["Recette", "Dépense", "Manifestation"];
        const typeLabels = { "Recette": "Recettes", "Dépense": "Dépenses", "Manifestation": "Manifestations" };
        types.forEach(t => {
            const catsOfType = STATE.categories.filter(c => c.type === t);
            if (catsOfType.length > 0) {
                let optGroup = `<optgroup label="${typeLabels[t]}">`;
                catsOfType.forEach(c => {
                    optGroup += `<option value="${c.id}">${c.libelle}</option>`;
                });
                optGroup += `</optgroup>`;
                filterCat.innerHTML += optGroup;
            }
        });
    }

    // Populate filter-depenses-cat
    const filterDepCat = document.getElementById("filter-depenses-cat");
    if (filterDepCat) {
        const val = filterDepCat.value;
        filterDepCat.innerHTML = `<option value="all">Toutes les catégories</option>`;
        STATE.categories.filter(c => c.type === "Dépense").forEach(c => {
            filterDepCat.innerHTML += `<option value="${c.id}">${c.libelle}</option>`;
        });
        if (val) filterDepCat.value = val;
    }

    // Populate filter-recettes-cat
    const filterRecCat = document.getElementById("filter-recettes-cat");
    if (filterRecCat) {
        const val = filterRecCat.value;
        filterRecCat.innerHTML = `<option value="all">Toutes les catégories</option>`;
        STATE.categories.filter(c => c.type === "Recette").forEach(c => {
            filterRecCat.innerHTML += `<option value="${c.id}">${c.libelle}</option>`;
        });
        if (val) filterRecCat.value = val;
    }

    const filterManif = document.getElementById("filter-manifestation");
    if (filterManif) {
        const val = filterManif.value;
        filterManif.innerHTML = `<option value="all">Toutes les manifestations</option>`;
        const periodManifs = STATE.manifestations.filter(m => !m.date_debut || isDateInPeriod(m.date_debut, STATE.currentPeriod));
        periodManifs.forEach(m => {
            filterManif.innerHTML += `<option value="${m.id}">${m.nom}</option>`;
        });
        if (val) filterManif.value = val;
    }

    // 4. Meeting Notes manifestations link options
    const noteManif = document.getElementById("edit-note-manif");
    if (noteManif) {
        const val = noteManif.value;
        noteManif.innerHTML = `<option value="">-- Aucun événement lié --</option>`;
        const periodManifs = STATE.manifestations.filter(m => {
            if (val && m.id === val) return true;
            if (!m.date_debut) return true;
            return isDateInPeriod(m.date_debut, STATE.currentPeriod);
        });
        periodManifs.forEach(m => {
            noteManif.innerHTML += `<option value="${m.id}">${m.nom}</option>`;
        });
        if (val) noteManif.value = val;
    }

    // 5. Populate manifestation fete-expense-cat dropdown dynamically
    const feteExpenseCat = document.getElementById("fete-expense-cat");
    if (feteExpenseCat) {
        const val = feteExpenseCat.value;
        feteExpenseCat.innerHTML = "";
        STATE.categories.filter(c => c.type === "Manifestation").forEach(c => {
            feteExpenseCat.innerHTML += `<option value="${c.id}">${c.libelle}</option>`;
        });
        if (val && STATE.categories.some(c => c.id === val)) {
            feteExpenseCat.value = val;
        }
    }

    // 6. Populate Salle des Fêtes reservation types & tariff presets dropdowns
    populateSalleTypeDropdowns();
    populateSalleTarifPresetsDropdown();
}

function updateTransactionCategoriesDropdown() {
    const txCat = document.getElementById("transaction-categorie");
    if (!txCat) return;
    
    const fluxSelect = document.getElementById("transaction-flux");
    const manifSelect = document.getElementById("transaction-manifestation");
    
    const flux = fluxSelect ? fluxSelect.value : "Recette";
    const manifId = manifSelect ? manifSelect.value : "";
    
    const currentSelectedCat = txCat.value;
    txCat.innerHTML = "";
    
    let filteredCats = [];
    if (manifId) {
        // If linked to a manifestation, only show Manifestation type categories
        filteredCats = STATE.categories.filter(c => c.type === "Manifestation");
    } else {
        // Else, show categories matching flow type
        const typeQuery = flux === "Recette" ? "Recette" : "Dépense";
        filteredCats = STATE.categories.filter(c => c.type === typeQuery);
    }
    
    filteredCats.forEach(c => {
        txCat.innerHTML += `<option value="${c.id}">${c.libelle}</option>`;
    });
    
    // Try to restore previous selection if valid
    if (currentSelectedCat && filteredCats.some(c => c.id === currentSelectedCat)) {
        txCat.value = currentSelectedCat;
    }
}

function setTransactionFluxDisplay(flux) {
    const fluxInput = document.getElementById("transaction-flux");
    if (fluxInput) fluxInput.value = flux;
    
    const displayEl = document.getElementById("transaction-flux-display");
    const textEl = document.getElementById("transaction-flux-text");
    if (displayEl && textEl) {
        if (flux === "Recette") {
            displayEl.style.background = "rgba(16, 185, 129, 0.12)";
            displayEl.style.color = "var(--secondary)";
            displayEl.style.border = "1px solid rgba(16, 185, 129, 0.3)";
            textEl.innerHTML = `<i data-lucide="plus-circle" style="width: 18px; height: 18px; vertical-align: middle;"></i> <strong>Recette</strong> (Entrée d'argent)`;
        } else {
            displayEl.style.background = "rgba(239, 68, 68, 0.12)";
            displayEl.style.color = "var(--danger)";
            displayEl.style.border = "1px solid rgba(239, 68, 68, 0.3)";
            textEl.innerHTML = `<i data-lucide="minus-circle" style="width: 18px; height: 18px; vertical-align: middle;"></i> <strong>Dépense</strong> (Sortie d'argent)`;
        }
        safeCreateIcons();
    }
}

function openNewTransactionModal(fixedType = "Dépense") {
    const flux = (fixedType === "Recette") ? "Recette" : "Dépense";

    // If on Comptabilité tab, automatically switch to the matching sub-tab
    const comptabilitePane = document.getElementById("tab-comptabilite");
    if (comptabilitePane && comptabilitePane.classList.contains("active")) {
        const targetSubtab = (flux === "Recette") ? "recettes-generales" : "depenses-generales";
        const subBtn = comptabilitePane.querySelector(`.sub-tab-btn[data-subtab="${targetSubtab}"]`);
        if (subBtn && !subBtn.classList.contains("active")) {
            subBtn.click();
        }
    }

    document.getElementById("form-transaction").reset();
    document.getElementById("transaction-id").value = "";
    document.getElementById("transaction-modal-title").innerText = (flux === "Recette") ? "Nouvelle Recette" : "Nouvelle Dépense";
    
    document.getElementById("transaction-date").value = formatDate(new Date());
    document.getElementById("transaction-quantite").value = 1;
    document.getElementById("transaction-prix").value = "";
    document.getElementById("transaction-montant").value = "";
    document.getElementById("transaction-paye").checked = true;
    if (document.getElementById("transaction-rapproche")) {
        document.getElementById("transaction-rapproche").checked = false;
    }
    if (document.getElementById("transaction-rapproche")) {
        document.getElementById("transaction-rapproche").checked = false;
    }
    if (document.getElementById("transaction-moyen-info")) {
        document.getElementById("transaction-moyen-info").value = "";
    }
    
    setTransactionFluxDisplay(flux);
    updateTransactionCategoriesDropdown();
    toggleTransactionDetails();
    toggleChequeFields('transaction');
    
    openModal("modal-transaction");
}

// ============================================================================
// --- 16. UTILITY METHODS (DATES, CALCULATIONS) ---
// ============================================================================
function getMonday(d) {
    d = new Date(d);
    var day = d.getDay(),
        diff = d.getDate() - day + (day == 0 ? -6:1); // adjust when day is sunday
    return new Date(d.setDate(diff));
}

function addDays(date, days) {
    var result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
}

function formatDate(date) {
    var d = new Date(date),
        month = '' + (d.getMonth() + 1),
        day = '' + d.getDate(),
        year = d.getFullYear();

    if (month.length < 2) month = '0' + month;
    if (day.length < 2) day = '0' + day;

    return [year, month, day].join('-');
}

function formatDateFrench(date) {
    const options = { day: 'numeric', month: 'long', year: 'numeric' };
    return date.toLocaleDateString('fr-FR', options);
}

function getYearsSince(date) {
    const diffMs = Date.now() - date.getTime();
    const ageDate = new Date(diffMs);
    return Math.abs(ageDate.getUTCFullYear() - 1970) + (ageDate.getUTCMonth() / 12) + (ageDate.getUTCDate() / 365);
}

// ============================================================================
// --- 17. CATEGORIES MANAGEMENT (SETTINGS) ---
// ============================================================================
function renderSettingsCategoriesList() {
    const listBody = document.getElementById("settings-categories-list");
    if (!listBody) return;
    listBody.innerHTML = "";
    
    STATE.categories.forEach(c => {
        const isDefault = DEFAULT_CATEGORIES.some(dc => dc.id === c.id);
        const badgeClass = c.type === 'Recette' ? 'badge-success' : (c.type === 'Dépense' ? 'badge-danger' : 'badge-primary');
        const typeLabel = c.type || 'Recette';
        
        listBody.innerHTML += `
            <tr>
                <td style="font-weight: 500;">
                    ${c.libelle} ${isDefault ? '<span style="font-size: 0.75rem; color: var(--text-muted); font-weight: normal; margin-left: 8px;">(Système)</span>' : ''}
                </td>
                <td>
                    <span class="badge ${badgeClass}">${typeLabel}</span>
                </td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-icon-only" onclick="editCategory('${c.id}')" title="Modifier">
                            <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only" style="color: var(--danger);" onclick="deleteCategory('${c.id}')" title="Supprimer">
                            <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });
    safeCreateIcons();
}

function editCategory(id) {
    const c = STATE.categories.find(item => item.id === id);
    if (!c) return;
    
    document.getElementById("category-id").value = c.id;
    document.getElementById("category-libelle").value = c.libelle;
    document.getElementById("category-type").value = c.type || "Recette";
    
    document.getElementById("category-form-title").innerText = "Modifier la Catégorie";
    document.getElementById("btn-cancel-category-edit").style.display = "inline-flex";
}

function cancelCategoryEdit() {
    document.getElementById("form-category").reset();
    document.getElementById("category-id").value = "";
    document.getElementById("category-form-title").innerText = "Ajouter une Catégorie";
    document.getElementById("btn-cancel-category-edit").style.display = "none";
}

function saveCategory(e) {
    e.preventDefault();
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    const id = document.getElementById("category-id").value;
    const libelle = document.getElementById("category-libelle").value.trim();
    const type = document.getElementById("category-type").value;
    
    if (!libelle || !type) return;
    
    const data = { libelle, type };
    
    if (isCloudDb()) {
        if (id) {
            db.collection("categories").doc(id).update(data)
                .then(() => {
                    cancelCategoryEdit();
                })
                .catch(err => alert("Erreur d'enregistrement: " + err));
        } else {
            db.collection("categories").add(data)
                .then(() => {
                    cancelCategoryEdit();
                })
                .catch(err => alert("Erreur d'enregistrement: " + err));
        }
    } else {
        if (id) {
            const idx = STATE.categories.findIndex(c => c.id === id);
            STATE.categories[idx] = { id, ...data };
        } else {
            const newId = "cat-" + Date.now();
            STATE.categories.push({ id: newId, ...data });
        }
        saveState();
        cancelCategoryEdit();
        refreshAllViews();
    }
}

function deleteCategory(id) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    const inUseCount = STATE.transactions.filter(t => t.categorie_id === id).length;
    if (inUseCount > 0) {
        if (!confirm(`Cette catégorie est utilisée par ${inUseCount} transaction(s). Sa suppression dissociera ces transactions. Voulez-vous continuer ?`)) {
            return;
        }
    }
    
    if (isCloudDb()) {
        // Dissociate transactions first in Cloud
        STATE.transactions.filter(t => t.categorie_id === id).forEach(t => {
            db.collection("transactions").doc(t.id).update({ categorie_id: "" });
        });
        
        db.collection("categories").doc(id).delete()
            .catch(err => alert("Erreur de suppression: " + err));
    } else {
        STATE.transactions.forEach(t => {
            if (t.categorie_id === id) t.categorie_id = "";
        });
        STATE.categories = STATE.categories.filter(c => c.id !== id);
        saveState();
        refreshAllViews();
    }
}

// ============================================================================
// --- 24. FETE RURALE MODULE CONTROLLER & HANDLERS ---
// ============================================================================

// Helper to save data either locally or on Firebase
function saveFeteData(collectionName, item, callback) {
    if (isCloudDb()) {
        const id = item.id;
        db.collection(collectionName).doc(id).set(item)
            .then(() => {
                if (callback) callback();
            })
            .catch(err => {
                console.error("Firebase error writing to " + collectionName, err);
                alert("Erreur lors de la sauvegarde sur Firebase : " + err.message);
            });
    } else {
        const index = STATE[collectionName].findIndex(x => x.id === item.id);
        if (index > -1) {
            STATE[collectionName][index] = item;
        } else {
            STATE[collectionName].push(item);
        }
        saveState();
        if (callback) callback();
    }
}

// Helper to delete data either locally or on Firebase
function deleteFeteData(collectionName, id, callback) {
    if (isCloudDb()) {
        db.collection(collectionName).doc(id).delete()
            .then(() => {
                if (callback) callback();
            })
            .catch(err => {
                console.error("Firebase error deleting from " + collectionName, err);
                alert("Erreur lors de la suppression sur Firebase : " + err.message);
            });
    } else {
        STATE[collectionName] = STATE[collectionName].filter(x => x.id !== id);
        saveState();
        if (callback) callback();
    }
}


// Synchronize Fête financial transactions to general transactions ledger
function syncFeteFinancialToTransactions(txId, txData, callback) {
    if (!txId) {
        // Create new transaction
        const newTxId = "tx-" + Date.now() + "-" + Math.random().toString(36).substr(2, 5);
        const txObj = {
            id: newTxId,
            date_transaction: txData.date,
            description: txData.description,
            type_flux: txData.type_flux,
            montant: Number(txData.montant),
            quantite: 1,
            prix: Number(txData.montant),
            paye: txData.paye !== undefined ? txData.paye : true,
            rapproche: txData.rapproche !== undefined ? txData.rapproche : false,
            statut: txData.statut || (txData.rapproche ? "Rapproché" : (txData.paye ? "Payé" : "En attente")),
            moyen_payement: txData.moyen_payement || "Espèces",
            categorie_id: txData.categorie_id,
            adherent_id: "",
            manifestation_id: txData.manifestation_id !== undefined ? txData.manifestation_id : "",
            investissement_id: "",
            produit_id: "",
            num_cheque: txData.num_cheque || "",
            cheque_encaisse: txData.cheque_encaisse || false,
            moyen_payement_info: txData.moyen_payement_info || "",
            num_recu: txData.moyen_payement_info || ""
        };

        if (isCloudDb()) {
            db.collection("transactions").doc(newTxId).set(txObj)
                .then(() => {
                    if (callback) callback(newTxId);
                })
                .catch(err => alert("Erreur de synchronisation comptable: " + err));
        } else {
            STATE.transactions.push(txObj);
            saveState();
            if (callback) callback(newTxId);
        }
    } else {
        // Update existing transaction
        if (isCloudDb()) {
            db.collection("transactions").doc(txId).get()
                .then(doc => {
                    if (doc.exists) {
                        const existing = doc.data();
                        const updatedTx = {
                            ...existing,
                            date_transaction: txData.date,
                            description: txData.description,
                            type_flux: txData.type_flux,
                            montant: Number(txData.montant),
                            prix: Number(txData.montant),
                            paye: txData.paye !== undefined ? txData.paye : true,
                            rapproche: txData.rapproche !== undefined ? txData.rapproche : (existing.rapproche || false),
                            statut: txData.statut !== undefined ? txData.statut : (existing.statut || (txData.paye ? "Payé" : "En attente")),
                            moyen_payement: txData.moyen_payement || "Espèces",
                            categorie_id: txData.categorie_id,
                            manifestation_id: txData.manifestation_id !== undefined ? txData.manifestation_id : (existing.manifestation_id || "man-fete-rurale"),
                            num_cheque: txData.num_cheque !== undefined ? txData.num_cheque : (existing.num_cheque || ""),
                            cheque_encaisse: txData.cheque_encaisse !== undefined ? txData.cheque_encaisse : (existing.cheque_encaisse || false),
                            moyen_payement_info: txData.moyen_payement_info !== undefined ? txData.moyen_payement_info : (existing.moyen_payement_info || ""),
                            num_recu: txData.moyen_payement_info !== undefined ? txData.moyen_payement_info : (existing.num_recu || "")
                        };
                        db.collection("transactions").doc(txId).set(updatedTx)
                            .then(() => {
                                if (callback) callback(txId);
                            })
                            .catch(err => alert("Erreur d'édition comptable: " + err));
                    } else {
                        // Recreate if deleted
                        syncFeteFinancialToTransactions("", txData, callback);
                    }
                });
        } else {
            const idx = STATE.transactions.findIndex(t => t.id === txId);
            if (idx > -1) {
                STATE.transactions[idx] = {
                    ...STATE.transactions[idx],
                    date_transaction: txData.date,
                    description: txData.description,
                    type_flux: txData.type_flux,
                    montant: Number(txData.montant),
                    prix: Number(txData.montant),
                    paye: txData.paye !== undefined ? txData.paye : true,
                    rapproche: txData.rapproche !== undefined ? txData.rapproche : (STATE.transactions[idx].rapproche || false),
                    statut: txData.statut !== undefined ? txData.statut : (STATE.transactions[idx].statut || (txData.paye ? "Payé" : "En attente")),
                    moyen_payement: txData.moyen_payement || "Espèces",
                    categorie_id: txData.categorie_id,
                    manifestation_id: txData.manifestation_id !== undefined ? txData.manifestation_id : (STATE.transactions[idx].manifestation_id || ""),
                    num_cheque: txData.num_cheque !== undefined ? txData.num_cheque : (STATE.transactions[idx].num_cheque || ""),
                    cheque_encaisse: txData.cheque_encaisse !== undefined ? txData.cheque_encaisse : (STATE.transactions[idx].cheque_encaisse || false),
                    moyen_payement_info: txData.moyen_payement_info !== undefined ? txData.moyen_payement_info : (STATE.transactions[idx].moyen_payement_info || ""),
                    num_recu: txData.moyen_payement_info !== undefined ? txData.moyen_payement_info : (STATE.transactions[idx].num_recu || "")
                };
                saveState();
                if (callback) callback(txId);
            } else {
                syncFeteFinancialToTransactions("", txData, callback);
            }
        }
    }
}

// Delete synchronized transaction
function deleteFeteFinancialTransaction(txId, callback) {
    if (!txId) {
        if (callback) callback();
        return;
    }
    if (isCloudDb()) {
        db.collection("transactions").doc(txId).delete()
            .then(() => {
                if (callback) callback();
            })
            .catch(err => console.error("Error deleting synced transaction: ", err));
    } else {
        STATE.transactions = STATE.transactions.filter(t => t.id !== txId);
        saveState();
        if (callback) callback();
    }
}

// Convert files to base64 dynamically
function handleFeteFile(event, hiddenInputId) {
    const file = event.target.files[0];
    if (!file) return;
    
    if (file.size > 2 * 1024 * 1024) {
        alert("L'image est trop volumineuse (maximum 2 Mo). Veuillez choisir une autre image ou la compresser.");
        event.target.value = "";
        return;
    }

    if (isCloudDb()) {
        const fileInput = event.target;
        const fileInputLabel = fileInput.nextElementSibling;
        const originalText = fileInputLabel ? fileInputLabel.innerText : "";
        if (fileInputLabel) {
            fileInputLabel.innerText = "Téléchargement en cours...";
        }
        
        uploadFileToStorage(file, 'uploads')
            .then(url => {
                document.getElementById(hiddenInputId).value = url;
                if (fileInputLabel) {
                    fileInputLabel.innerText = "Fichier prêt !";
                }
            }).catch(err => {
                console.error("Storage upload failed:", err);
                alert("Échec du téléchargement du fichier : " + err.message);
                if (fileInputLabel) {
                    fileInputLabel.innerText = originalText || "Choisir un fichier";
                }
                fileInput.value = "";
            });
    } else {
        const reader = new FileReader();
        reader.onload = function(e) {
            document.getElementById(hiddenInputId).value = e.target.result;
        };
        reader.readAsDataURL(file);
    }
}

// Image Viewer modal trigger
function openFeteImageViewer(title, dataUrl) {
    if (!dataUrl) return;
    document.getElementById("fete-viewer-title").innerText = title;
    document.getElementById("fete-viewer-img").src = dataUrl;
    openModal("modal-fete-viewer");
}

// --- STANDS CRUD & HANDLERS ---
function openFeteStandModal() {
    document.getElementById("form-fete-stand").reset();
    document.getElementById("fete-stand-id").value = "";
    const m = STATE.manifestations.find(item => item.id === activeManifestationId);
    const mName = m ? m.nom : "Manifestation";
    document.getElementById("fete-stand-modal-title").innerText = "Nouveau Stand - " + mName;
    openModal("modal-fete-stand");
}

function editFeteStand(id) {
    const stand = STATE.feteRuraleStands.find(s => s.id === id);
    if (!stand) return;
    
    document.getElementById("fete-stand-id").value = stand.id;
    document.getElementById("fete-stand-nom").value = stand.nom;
    document.getElementById("fete-stand-fond").value = stand.fond_de_caisse;
    document.getElementById("fete-stand-modal-title").innerText = "Modifier le Stand";
    
    openModal("modal-fete-stand");
}

function saveFeteStand(e) {
    e.preventDefault();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("fete-stand-id").value || "stand-" + Date.now();
    const nom = document.getElementById("fete-stand-nom").value;
    const fond = Number(document.getElementById("fete-stand-fond").value) || 0;
    
    const standObj = { id, nom, fond_de_caisse: fond, manifestation_id: activeManifestationId };
    saveFeteData("feteRuraleStands", standObj, () => {
        closeModal("modal-fete-stand");
        document.getElementById("form-fete-stand").reset();
        document.getElementById("fete-stand-id").value = "";
        refreshAllViews();
    });
}

function deleteFeteStand(id) {
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const stand = STATE.feteRuraleStands.find(s => s.id === id);
    if (!stand) return;
    
    const receiptsCount = STATE.feteRuraleReceipts.filter(r => r.stand_id === id).length;
    if (receiptsCount > 0) {
        if (!confirm(`Ce stand contient ${receiptsCount} relevé(s) de caisse. Les supprimer supprimera également les transactions comptables associées. Voulez-vous continuer ?`)) {
            return;
        }
    }
    
    const relatedReceipts = STATE.feteRuraleReceipts.filter(r => r.stand_id === id);
    let deletedCount = 0;
    
    function deleteNext() {
        if (deletedCount < relatedReceipts.length) {
            const rec = relatedReceipts[deletedCount];
            deleteFeteFinancialTransaction(rec.transaction_id, () => {
                deleteFeteData("feteRuraleReceipts", rec.id, () => {
                    deletedCount++;
                    deleteNext();
                });
            });
        } else {
            deleteFeteData("feteRuraleStands", id, () => {
                refreshAllViews();
            });
        }
    }
    deleteNext();
}

// --- RECEIPTS CRUD & HANDLERS ---
function openFeteReceiptModalForStand(standId) {
    const stand = STATE.feteRuraleStands.find(s => s.id === standId);
    if (!stand) return;
    
    document.getElementById("form-fete-receipt").reset();
    document.getElementById("fete-receipt-id").value = "";
    document.getElementById("fete-receipt-stand-id").value = standId;
    document.getElementById("fete-receipt-stand-nom").value = stand.nom;
    document.getElementById("fete-receipt-date").value = new Date().toISOString().split('T')[0];
    if (document.getElementById("fete-receipt-moyen")) {
        document.getElementById("fete-receipt-moyen").value = "Espèces";
    }
    if (document.getElementById("fete-receipt-moyen-info")) {
        document.getElementById("fete-receipt-moyen-info").value = "";
    }
    
    openModal("modal-fete-receipt");
}

function editFeteReceipt(id) {
    const rec = STATE.feteRuraleReceipts.find(r => r.id === id);
    if (!rec) return;
    const stand = STATE.feteRuraleStands.find(s => s.id === rec.stand_id);
    if (!stand) return;
    
    document.getElementById("fete-receipt-id").value = rec.id;
    document.getElementById("fete-receipt-stand-id").value = rec.stand_id;
    document.getElementById("fete-receipt-stand-nom").value = stand.nom;
    document.getElementById("fete-receipt-date").value = rec.date;
    document.getElementById("fete-receipt-montant").value = rec.montant;
    if (document.getElementById("fete-receipt-moyen")) {
        document.getElementById("fete-receipt-moyen").value = rec.moyen_payement || "Espèces";
    }
    if (document.getElementById("fete-receipt-moyen-info")) {
        document.getElementById("fete-receipt-moyen-info").value = rec.moyen_payement_info || "";
    }
    document.getElementById("fete-receipt-comment").value = rec.comment || "";
    
    openModal("modal-fete-receipt");
}

function saveFeteReceipt(e) {
    e.preventDefault();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("fete-receipt-id").value || "rec-" + Date.now();
    const standId = document.getElementById("fete-receipt-stand-id").value;
    const date = document.getElementById("fete-receipt-date").value || formatDate(new Date());
    const montant = Number(document.getElementById("fete-receipt-montant").value) || 0;
    const cleanComment = document.getElementById("fete-receipt-comment").value.trim();
    const moyen = document.getElementById("fete-receipt-moyen") ? document.getElementById("fete-receipt-moyen").value : "Espèces";
    const moyenInfo = document.getElementById("fete-receipt-moyen-info") ? document.getElementById("fete-receipt-moyen-info").value.trim() : "";
    const packedComment = packReceiptComment(cleanComment, moyen, moyenInfo);
    
    const rec = STATE.feteRuraleReceipts.find(r => r.id === id);
    const existingTxId = rec ? rec.transaction_id : "";

    const finishSave = () => {
        const receiptObj = {
            id,
            stand_id: standId,
            date,
            montant,
            comment: packedComment,
            moyen_payement: moyen,
            moyen_payement_info: moyenInfo,
            transaction_id: "",
            manifestation_id: activeManifestationId
        };
        saveFeteData("feteRuraleReceipts", receiptObj, () => {
            closeModal("modal-fete-receipt");
            document.getElementById("form-fete-receipt").reset();
            document.getElementById("fete-receipt-id").value = "";
            refreshAllViews();
        });
    };

    if (existingTxId) {
        deleteFeteFinancialTransaction(existingTxId, finishSave);
    } else {
        finishSave();
    }
}

function deleteFeteReceipt(id) {
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const rec = STATE.feteRuraleReceipts.find(r => r.id === id);
    if (!rec) return;
    if (!confirm("Voulez-vous vraiment supprimer ce relevé de caisse ?")) return;
    
    if (rec.transaction_id) {
        deleteFeteFinancialTransaction(rec.transaction_id, () => {
            deleteFeteData("feteRuraleReceipts", id, () => {
                refreshAllViews();
            });
        });
    } else {
        deleteFeteData("feteRuraleReceipts", id, () => {
            refreshAllViews();
        });
    }
}

// --- EXPENSES CRUD & HANDLERS ---
function openFeteExpenseModal() {
    const feteExpenseCat = document.getElementById("fete-expense-cat");
    if (feteExpenseCat && feteExpenseCat.options.length === 0) {
        populateSelectOptions();
    }
    document.getElementById("form-fete-expense").reset();
    document.getElementById("fete-expense-id").value = "";
    document.getElementById("fete-expense-date").value = new Date().toISOString().split('T')[0];
    document.getElementById("fete-expense-scan-data").value = "";
    if (document.getElementById("fete-expense-equipement")) {
        document.getElementById("fete-expense-equipement").value = "";
    }
    if (document.getElementById("fete-expense-num-cheque")) {
        document.getElementById("fete-expense-num-cheque").value = "";
    }
    if (document.getElementById("fete-expense-cheque-encaisse")) {
        document.getElementById("fete-expense-cheque-encaisse").checked = false;
    }
    if (document.getElementById("fete-expense-rapproche")) {
        document.getElementById("fete-expense-rapproche").checked = false;
    }
    if (document.getElementById("fete-expense-moyen-info")) {
        document.getElementById("fete-expense-moyen-info").value = "";
    }
    toggleChequeFields('fete-expense');
    
    const m = STATE.manifestations.find(item => item.id === activeManifestationId);
    const mName = m ? m.nom : "Manifestation";
    document.getElementById("fete-expense-modal-title").innerText = "Nouvelle Dépense - " + mName;
    
    openModal("modal-fete-expense");
}

function openManifestationExpenseModalDirectly(id) {
    activeManifestationId = id;
    openFeteExpenseModal();
}

function openDashboardManifExpensePicker() {
    if (!hasWritePermission("manifestations")) {
        alert("Vous n'avez pas la permission d'ajouter une dépense de manifestation.");
        return;
    }

    const manifs = Array.isArray(STATE.manifestations) ? STATE.manifestations : [];
    if (manifs.length === 0) {
        alert("Aucune manifestation enregistrée. Créez d'abord une manifestation dans l'onglet Manifestations.");
        return;
    }

    const select = document.getElementById("pick-manif-expense-select");
    if (!select) return;

    select.innerHTML = "";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "— Choisir une manifestation —";
    select.appendChild(placeholder);

    const currentPeriod = STATE.currentPeriod;
    const inPeriod = manifs
        .filter(m => !m.date_debut || isDateInPeriod(m.date_debut, currentPeriod))
        .slice()
        .sort((a, b) => (a.date_debut || "").localeCompare(b.date_debut || ""));
    const otherPeriod = manifs
        .filter(m => m.date_debut && !isDateInPeriod(m.date_debut, currentPeriod))
        .slice()
        .sort((a, b) => (b.date_debut || "").localeCompare(a.date_debut || ""));

    const formatManifOptionLabel = (m) => {
        const name = m.nom || "Manifestation sans nom";
        if (m.date_debut) {
            return `${name} (${formatIsoDateShortFR(m.date_debut)})`;
        }
        return name;
    };

    if (inPeriod.length > 0 && otherPeriod.length > 0) {
        const grpCurrent = document.createElement("optgroup");
        grpCurrent.label = `Période en cours (${currentPeriod})`;
        inPeriod.forEach(m => {
            const opt = document.createElement("option");
            opt.value = m.id;
            opt.textContent = formatManifOptionLabel(m);
            grpCurrent.appendChild(opt);
        });
        select.appendChild(grpCurrent);

        const grpOther = document.createElement("optgroup");
        grpOther.label = "Autres périodes";
        otherPeriod.forEach(m => {
            const opt = document.createElement("option");
            opt.value = m.id;
            opt.textContent = formatManifOptionLabel(m);
            grpOther.appendChild(opt);
        });
        select.appendChild(grpOther);
    } else {
        const list = inPeriod.length > 0 ? inPeriod : otherPeriod;
        list.forEach(m => {
            const opt = document.createElement("option");
            opt.value = m.id;
            opt.textContent = formatManifOptionLabel(m);
            select.appendChild(opt);
        });
    }

    select.value = "";
    openModal("modal-pick-manif-expense");
    setTimeout(() => select.focus(), 50);
}

function onPickManifExpenseSelectChange(manifId) {
    if (!manifId) return;
    closeModal("modal-pick-manif-expense");
    openManifestationExpenseModalDirectly(manifId);
}

function confirmPickManifForExpense(e) {
    if (e) e.preventDefault();
    const select = document.getElementById("pick-manif-expense-select");
    const manifId = select ? select.value : "";
    if (!manifId) return;
    closeModal("modal-pick-manif-expense");
    openManifestationExpenseModalDirectly(manifId);
}

function editFeteExpense(id) {
    let exp = STATE.feteRuraleExpenses.find(e => e.id === id);
    if (!exp && id.startsWith("tx-exp-")) {
        const txId = id.replace("tx-exp-", "");
        const t = STATE.transactions.find(tx => tx.id === txId);
        if (t) {
            editTransaction(t.id);
            return;
        }
    }
    if (!exp) return;
    
    document.getElementById("fete-expense-id").value = exp.id;
    document.getElementById("fete-expense-desc").value = (exp.description || "").replace(/^\[Déduction Réserve\]\s*/i, "").trim();
    document.getElementById("fete-expense-date").value = exp.date;
    document.getElementById("fete-expense-montant").value = Math.abs(Number(exp.montant) || 0);
    let targetCatId = exp.categorie;
    if (!STATE.categories.some(c => c.id === targetCatId)) {
        const found = STATE.categories.find(c => c.type === "Manifestation" && c.libelle.toLowerCase() === (exp.categorie || "").toLowerCase());
        if (found) targetCatId = found.id;
    }
    document.getElementById("fete-expense-cat").value = targetCatId;
    document.getElementById("fete-expense-moyen").value = exp.moyen_payement || "Espèces";
    document.getElementById("fete-expense-payea").value = exp.paye_a;
    document.getElementById("fete-expense-paye").checked = exp.paye;
    document.getElementById("fete-expense-comment").value = exp.commentaire || "";
    document.getElementById("fete-expense-scan-data").value = exp.scan || "";
    if (document.getElementById("fete-expense-equipement")) {
        document.getElementById("fete-expense-equipement").value = exp.equipement_id || "";
    }
    if (document.getElementById("fete-expense-num-cheque")) {
        document.getElementById("fete-expense-num-cheque").value = exp.num_cheque || "";
    }
    if (document.getElementById("fete-expense-cheque-encaisse")) {
        document.getElementById("fete-expense-cheque-encaisse").checked = !!exp.cheque_encaisse;
    }
    if (document.getElementById("fete-expense-rapproche")) {
        document.getElementById("fete-expense-rapproche").checked = isTransactionRapproche(exp);
    }
    if (document.getElementById("fete-expense-moyen-info")) {
        document.getElementById("fete-expense-moyen-info").value = exp.moyen_payement_info || "";
    }
    toggleChequeFields('fete-expense');

    document.getElementById("fete-expense-modal-title").innerText = "Modifier la Dépense";
    
    openModal("modal-fete-expense");
}

function saveFeteExpense(e) {
    e.preventDefault();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("fete-expense-id").value || "exp-" + Date.now();
    const description = document.getElementById("fete-expense-desc").value.trim() || "Dépense";
    const date = document.getElementById("fete-expense-date").value || formatDate(new Date());
    const montant = Number(document.getElementById("fete-expense-montant").value) || 0;
    const feteCat = document.getElementById("fete-expense-cat").value || "autre";
    const moyen = document.getElementById("fete-expense-moyen").value || "Espèces";
    const payea = document.getElementById("fete-expense-payea").value.trim() || "";
    const paye = document.getElementById("fete-expense-paye").checked;
    const cleanComment = document.getElementById("fete-expense-comment").value.trim();
    const scan = document.getElementById("fete-expense-scan-data").value;
    const equipement_id = document.getElementById("fete-expense-equipement") ? document.getElementById("fete-expense-equipement").value : "";
    const num_cheque = document.getElementById("fete-expense-num-cheque") ? document.getElementById("fete-expense-num-cheque").value.trim() : "";
    const cheque_encaisse = document.getElementById("fete-expense-cheque-encaisse") ? document.getElementById("fete-expense-cheque-encaisse").checked : false;
    const isRapproche = document.getElementById("fete-expense-rapproche") ? document.getElementById("fete-expense-rapproche").checked : false;
    const moyenInfo = document.getElementById("fete-expense-moyen-info") ? document.getElementById("fete-expense-moyen-info").value.trim() : "";
    const packedComment = packCommentWithPaymentInfo(cleanComment, moyenInfo);
    
    const exp = STATE.feteRuraleExpenses.find(x => x.id === id);
    const existingTxId = exp ? (exp.reserve_transaction_id || exp.transaction_id || "") : "";
    const otherTxId = (exp && exp.reserve_transaction_id && exp.transaction_id && exp.reserve_transaction_id !== exp.transaction_id) ? exp.transaction_id : "";

    // Delete any secondary/duplicate transaction if it previously existed
    if (otherTxId) {
        deleteFeteFinancialTransaction(otherTxId);
    }
    
    if (moyen === 'Réserve') {
        // Seules les dépenses dont le moyen est "Réserve" créent une transaction comptable, et en négatif (-montant)
        const reserveTxData = {
            date,
            description: description,
            type_flux: 'Dépense',
            montant: -Math.abs(montant),
            prix: -Math.abs(montant),
            quantite: 1,
            paye: paye,
            rapproche: isRapproche,
            statut: isRapproche ? "Rapproché" : (paye ? "Payé" : "En attente"),
            moyen_payement: 'Réserve',
            categorie_id: feteCat,
            manifestation_id: activeManifestationId,
            equipement_id: equipement_id,
            moyen_payement_info: moyenInfo,
            num_cheque: num_cheque,
            cheque_encaisse: cheque_encaisse
        };

        syncFeteFinancialToTransactions(existingTxId, reserveTxData, (newTxId) => {
            const expenseObj = {
                id,
                description,
                date,
                montant,
                paye,
                rapproche: isRapproche,
                statut: isRapproche ? "Rapproché" : (paye ? "Payé" : "À payer"),
                moyen_payement: moyen,
                paye_a: payea,
                categorie: feteCat,
                commentaire: packedComment,
                moyen_payement_info: moyenInfo,
                scan,
                transaction_id: newTxId,
                reserve_transaction_id: newTxId,
                manifestation_id: activeManifestationId,
                equipement_id,
                num_cheque,
                cheque_encaisse
            };
            saveFeteData("feteRuraleExpenses", expenseObj, () => {
                closeModal("modal-fete-expense");
                document.getElementById("form-fete-expense").reset();
                document.getElementById("fete-expense-id").value = "";
                refreshBankReconciliationIfActive();
                refreshAllViews();
            });
        });
    } else {
        // Pour tout autre moyen de paiement (Espèces, Chèque, CB, Virement),
        // AUCUNE transaction dans les transactions générales (propre au budget manifestation).
        // Si cette dépense était précédemment payée par 'Réserve', supprimer la transaction associée.
        const finishSave = () => {
            const expenseObj = {
                id,
                description,
                date,
                montant,
                paye,
                rapproche: isRapproche,
                statut: isRapproche ? "Rapproché" : (paye ? "Payé" : "À payer"),
                moyen_payement: moyen,
                paye_a: payea,
                categorie: feteCat,
                commentaire: packedComment,
                moyen_payement_info: moyenInfo,
                scan,
                transaction_id: "",
                reserve_transaction_id: "",
                manifestation_id: activeManifestationId,
                equipement_id,
                num_cheque,
                cheque_encaisse
            };
            saveFeteData("feteRuraleExpenses", expenseObj, () => {
                closeModal("modal-fete-expense");
                document.getElementById("form-fete-expense").reset();
                document.getElementById("fete-expense-id").value = "";
                refreshBankReconciliationIfActive();
                refreshAllViews();
            });
        };

        if (existingTxId) {
            deleteFeteFinancialTransaction(existingTxId, finishSave);
        } else {
            finishSave();
        }
    }
}

function deleteFeteExpense(id) {
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    if (id.startsWith("tx-exp-")) {
        const txId = id.replace("tx-exp-", "");
        deleteTransaction(txId);
        return;
    }
    const exp = STATE.feteRuraleExpenses.find(e => e.id === id);
    if (!exp) return;
    if (!confirm("Voulez-vous vraiment supprimer cette dépense ?")) return;
    
    const txIdToDelete = exp.reserve_transaction_id || exp.transaction_id || "";
    const otherTxId = (exp.reserve_transaction_id && exp.transaction_id && exp.reserve_transaction_id !== exp.transaction_id) ? exp.transaction_id : "";

    if (otherTxId) {
        deleteFeteFinancialTransaction(otherTxId);
    }

    const finishDelete = () => {
        deleteFeteData("feteRuraleExpenses", id, () => {
            refreshAllViews();
        });
    };

    if (txIdToDelete) {
        deleteFeteFinancialTransaction(txIdToDelete, finishDelete);
    } else {
        finishDelete();
    }
}

// --- PARTNERS CRUD & HANDLERS ---
function openFetePartnerModal() {
    document.getElementById("form-fete-partner").reset();
    document.getElementById("fete-partner-id").value = "";
    document.getElementById("fete-partner-logo-data").value = "";
    if (document.getElementById("fete-partner-rapproche")) {
        document.getElementById("fete-partner-rapproche").checked = false;
    }
    if (document.getElementById("fete-partner-moyen-info")) {
        document.getElementById("fete-partner-moyen-info").value = "";
    }
    const m = STATE.manifestations.find(item => item.id === activeManifestationId);
    const mName = m ? m.nom : "Manifestation";
    document.getElementById("fete-partner-modal-title").innerText = "Nouveau Partenaire - " + mName;
    
    openModal("modal-fete-partner");
}

function editFetePartner(id) {
    const part = STATE.feteRuralePartners.find(p => p.id === id);
    if (!part) return;
    
    document.getElementById("fete-partner-id").value = part.id;
    document.getElementById("fete-partner-entreprise").value = part.entreprise;
    document.getElementById("fete-partner-contact").value = part.contact;
    document.getElementById("fete-partner-suivi").value = part.suivi_par;
    document.getElementById("fete-partner-montant").value = part.montant_sponsoring;
    document.getElementById("fete-partner-moyen").value = part.moyen_payement;
    document.getElementById("fete-partner-paye").checked = part.paye;
    if (document.getElementById("fete-partner-rapproche")) {
        document.getElementById("fete-partner-rapproche").checked = isTransactionRapproche(part);
    }
    document.getElementById("fete-partner-logo-data").value = part.logo || "";
    if (document.getElementById("fete-partner-moyen-info")) {
        document.getElementById("fete-partner-moyen-info").value = part.moyen_payement_info || "";
    }
    document.getElementById("fete-partner-modal-title").innerText = "Modifier le Partenaire";
    
    openModal("modal-fete-partner");
}

function saveFetePartner(e) {
    e.preventDefault();
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const id = document.getElementById("fete-partner-id").value || "part-" + Date.now();
    const entreprise = document.getElementById("fete-partner-entreprise").value.trim() || "Partenaire";
    const contact = document.getElementById("fete-partner-contact").value.trim();
    const suivi = document.getElementById("fete-partner-suivi").value.trim();
    const montant = Number(document.getElementById("fete-partner-montant").value) || 0;
    const moyen = document.getElementById("fete-partner-moyen").value || "Virement";
    const moyenInfo = document.getElementById("fete-partner-moyen-info") ? document.getElementById("fete-partner-moyen-info").value.trim() : "";
    const packedSuivi = packCommentWithPaymentInfo(suivi, moyenInfo);
    const paye = document.getElementById("fete-partner-paye").checked;
    const isRapproche = document.getElementById("fete-partner-rapproche") ? document.getElementById("fete-partner-rapproche").checked : false;
    const logo = document.getElementById("fete-partner-logo-data").value;
    
    const part = STATE.feteRuralePartners.find(x => x.id === id);
    const existingTxId = part ? part.transaction_id : "";

    const finishSave = () => {
        const partnerObj = {
            id,
            entreprise,
            contact,
            suivi_par: packedSuivi,
            paye,
            rapproche: isRapproche,
            statut: isRapproche ? "Rapproché" : (paye ? "Financement Reçu" : "Promesse en attente"),
            moyen_payement: moyen,
            moyen_payement_info: moyenInfo,
            montant_sponsoring: montant,
            logo,
            transaction_id: "",
            manifestation_id: activeManifestationId
        };
        saveFeteData("feteRuralePartners", partnerObj, () => {
            closeModal("modal-fete-partner");
            document.getElementById("form-fete-partner").reset();
            document.getElementById("fete-partner-id").value = "";
            refreshBankReconciliationIfActive();
            refreshAllViews();
        });
    };

    if (existingTxId) {
        deleteFeteFinancialTransaction(existingTxId, finishSave);
    } else {
        finishSave();
    }
}

function deleteFetePartner(id) {
    if (!hasWritePermission("manifestations")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const part = STATE.feteRuralePartners.find(p => p.id === id);
    if (!part) return;
    if (!confirm("Voulez-vous vraiment supprimer ce partenaire ?")) return;
    
    if (part.transaction_id) {
        deleteFeteFinancialTransaction(part.transaction_id, () => {
            deleteFeteData("feteRuralePartners", id, () => {
                refreshAllViews();
            });
        });
    } else {
        deleteFeteData("feteRuralePartners", id, () => {
            refreshAllViews();
        });
    }
}

// --- FETE RURALE CATEGORY EXPENSES POPOVER ---
function showCategoryExpensesPopover(e, categoryName) {
    const popover = document.getElementById("expense-category-popover");
    if (!popover) return;
    
    const itemsMap = STATE.currentManifCategoryExpenses || {};
    const items = itemsMap[categoryName] || [];
    
    if (items.length === 0) return;
    
    let totalAmt = 0;
    let listHtml = "";
    
    items.forEach(item => {
        totalAmt += Number(item.montant) || 0;
        const dateStr = item.date && item.date !== "--" ? formatDateFrench(new Date(item.date)) : "--";
        const paidBadge = item.paye ? 
            `<span style="color: #34d399; font-weight: 600;">Payé</span>` : 
            `<span style="color: #fbbf24; font-weight: 600;">À payer</span>`;
            
        listHtml += `
            <div class="category-popover-item">
                <div class="category-popover-item-header">
                    <span>${item.description}</span>
                    <span style="color: #f87171;">${Number(item.montant).toFixed(2)} €</span>
                </div>
                <div class="category-popover-item-sub">
                    <span>Payé à : ${item.paye_a || '--'} (${dateStr})</span>
                    <span>${paidBadge}</span>
                </div>
            </div>
        `;
    });
    
    popover.innerHTML = `
        <div class="category-popover-header">
            <div class="category-popover-title">📂 ${categoryName} (${items.length})</div>
            <div class="category-popover-total">${totalAmt.toFixed(2)} €</div>
        </div>
        <div class="category-popover-list">
            ${listHtml}
        </div>
    `;
    
    // Position popover near mouse or target element
    const clientX = e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 200);
    const clientY = e.clientY || (e.touches && e.touches[0] ? e.touches[0].clientY : 200);
    
    let top = clientY - 10;
    let left = clientX - 340;
    if (left < 10) {
        left = clientX + 20;
    }
    if (left + 330 > window.innerWidth) {
        left = Math.max(10, window.innerWidth - 340);
    }
    if (top + 280 > window.innerHeight) {
        top = Math.max(10, window.innerHeight - 290);
    }
    
    popover.style.left = left + "px";
    popover.style.top = top + "px";
    popover.classList.add("active");
}

function hideCategoryExpensesPopover() {
    const popover = document.getElementById("expense-category-popover");
    if (popover) {
        popover.classList.remove("active");
    }
}

// --- FETE RURALE RENDERER ---
function renderFeteRurale() {
    // Check if containers exist (handles cases before full HTML parse or testing)
    if (!document.getElementById("fete-stands-total-recettes")) return;

    const canWriteFete = hasWritePermission("manifestations");

    // Filter local collections for the active manifestation
    const stands = (STATE.feteRuraleStands || []).filter(s => s.manifestation_id === activeManifestationId);
    const receipts = (STATE.feteRuraleReceipts || []).filter(r => r.manifestation_id === activeManifestationId);
    let expenses = (STATE.feteRuraleExpenses || []).filter(e => e.manifestation_id === activeManifestationId);
    const partners = (STATE.feteRuralePartners || []).filter(p => p.manifestation_id === activeManifestationId);

    // Complement expenses with any general transaction linked to this manifestation not yet present in expenses
    const existingTxIds = new Set(expenses.map(e => e.transaction_id || e.reserve_transaction_id).filter(Boolean));
    (STATE.transactions || []).forEach(t => {
        if (t.manifestation_id === activeManifestationId && t.type_flux === "Dépense" && !existingTxIds.has(t.id)) {
            const cleanDesc = (t.description || "").replace(/^\[Déduction Réserve\]\s*/i, "").trim();
            expenses.push({
                id: "tx-exp-" + t.id,
                description: cleanDesc,
                date: t.date_transaction,
                montant: Math.abs(Number(t.montant)),
                paye: t.paye,
                moyen_payement: t.moyen_payement || "Réserve",
                paye_a: "Comptabilité générale",
                categorie: t.categorie_id,
                transaction_id: t.id,
                reserve_transaction_id: t.id,
                manifestation_id: activeManifestationId,
                num_cheque: t.num_cheque || "",
                cheque_encaisse: t.cheque_encaisse || false
            });
        }
    });

    // A. Calculate global manifestation dashboard metrics
    let totalRecList = {};
    let totalDepList = {};
    let grandTotalRec = 0;
    let grandTotalDep = 0;

    // 1. Stands receipts & cash float baseline expenses
    let totalFondsDeCaisse = 0;
    stands.forEach(s => {
        let standRec = 0;
        receipts.forEach(r => {
            if (r.stand_id === s.id) {
                standRec += Number(r.montant) || 0;
            }
        });
        if (standRec > 0) {
            const label = `Stand : ${s.nom}`;
            totalRecList[label] = (totalRecList[label] || 0) + standRec;
            grandTotalRec += standRec;
        }

        totalFondsDeCaisse += Number(s.fond_de_caisse) || 0;
    });

    if (totalFondsDeCaisse > 0) {
        const label = "Fonds de caisse (Stands)";
        totalDepList[label] = (totalDepList[label] || 0) + totalFondsDeCaisse;
        grandTotalDep += totalFondsDeCaisse;
    }

    // 2. Partners paid sponsorships
    let partnerRecTotal = 0;
    partners.forEach(p => {
        if (p.paye) {
            partnerRecTotal += Number(p.montant_sponsoring) || 0;
        }
    });
    if (partnerRecTotal > 0) {
        totalRecList["Partenaires (Sponsors)"] = partnerRecTotal;
        grandTotalRec += partnerRecTotal;
    }

    // 3. Other recettes from general transactions linked to this manifestation
    const syncedRecTxIds = new Set([
        ...receipts.map(r => r.transaction_id),
        ...partners.map(p => p.transaction_id)
    ]);
    STATE.transactions.forEach(t => {
        if (t.manifestation_id === activeManifestationId && t.type_flux === "Recette" && t.paye) {
            if (!syncedRecTxIds.has(t.id)) {
                const cat = STATE.categories.find(c => c.id === t.categorie_id);
                const label = cat ? cat.libelle : "Autre recette";
                totalRecList[label] = (totalRecList[label] || 0) + Number(t.montant);
                grandTotalRec += Number(t.montant);
            }
        }
    });

    let totalDepItemsMap = {};

    if (totalFondsDeCaisse > 0) {
        const label = "Fonds de caisse (Stands)";
        if (!totalDepItemsMap[label]) totalDepItemsMap[label] = [];
        stands.forEach(s => {
            if (Number(s.fond_de_caisse) > 0) {
                totalDepItemsMap[label].push({
                    date: "--",
                    description: `Fond de caisse : ${s.nom}`,
                    montant: Number(s.fond_de_caisse),
                    paye_a: "Stands manifestation",
                    paye: true
                });
            }
        });
    }

    // 4. Expenses specific to this manifestation (resolving category name)
    expenses.forEach(e => {
        const cat = STATE.categories.find(c => c.id === e.categorie);
        const label = cat ? cat.libelle : (e.categorie ? e.categorie.charAt(0).toUpperCase() + e.categorie.slice(1) : "Autre");
        const montant = Math.abs(Number(e.montant)) || 0;
        totalDepList[label] = (totalDepList[label] || 0) + montant;
        if (!totalDepItemsMap[label]) totalDepItemsMap[label] = [];
        totalDepItemsMap[label].push({
            date: e.date,
            description: (e.description || "").replace(/^\[Déduction Réserve\]\s*/i, "").trim(),
            montant: montant,
            paye_a: e.paye_a || "--",
            paye: e.paye
        });
        grandTotalDep += montant;
    });

    // 5. Other expenses from general transactions linked to this manifestation
    const syncedExpTxIds = new Set(expenses.map(e => e.transaction_id || e.reserve_transaction_id).filter(Boolean));
    STATE.transactions.forEach(t => {
        if (t.manifestation_id === activeManifestationId && t.type_flux === "Dépense" && t.paye) {
            if (!syncedExpTxIds.has(t.id)) {
                const cat = STATE.categories.find(c => c.id === t.categorie_id);
                const label = cat ? cat.libelle : "Autre dépense";
                const amt = Math.abs(Number(t.montant)) || 0;
                totalDepList[label] = (totalDepList[label] || 0) + amt;
                if (!totalDepItemsMap[label]) totalDepItemsMap[label] = [];
                totalDepItemsMap[label].push({
                    date: t.date_transaction,
                    description: (t.description || "").replace(/^\[Déduction Réserve\]\s*/i, "").trim(),
                    montant: amt,
                    paye_a: "Comptabilité générale",
                    paye: t.paye
                });
                grandTotalDep += amt;
            }
        }
    });

    STATE.currentManifCategoryExpenses = totalDepItemsMap;

    // Render Dashboard Cards
    const dashRec = document.getElementById("manif-dash-total-recettes");
    const dashDep = document.getElementById("manif-dash-total-depenses");
    const dashBilan = document.getElementById("manif-dash-total-bilan");

    if (dashRec) dashRec.innerText = grandTotalRec.toFixed(2) + " €";
    if (dashDep) dashDep.innerText = grandTotalDep.toFixed(2) + " €";
    if (dashBilan) {
        const netBilan = grandTotalRec - grandTotalDep;
        dashBilan.innerText = netBilan.toFixed(2) + " €";
        if (netBilan > 0) {
            dashBilan.style.color = "var(--secondary)";
        } else if (netBilan < 0) {
            dashBilan.style.color = "var(--danger)";
        } else {
            dashBilan.style.color = "var(--text-main)";
        }
    }

    // Render Dashboard Tables
    const dashRecBody = document.getElementById("manif-dash-recettes-breakdown");
    if (dashRecBody) {
        const keys = Object.keys(totalRecList);
        if (keys.length === 0) {
            dashRecBody.innerHTML = `<tr><td colspan="2" style="text-align: center; color: var(--text-muted); padding: 12px;">Aucune recette</td></tr>`;
        } else {
            let dRecHtml = '';
            keys.forEach(k => {
                dRecHtml += `
                    <tr>
                        <td style="font-weight: 500;">${k}</td>
                        <td style="text-align: right; font-weight: 600; color: var(--secondary);">${totalRecList[k].toFixed(2)} €</td>
                    </tr>
                `;
            });
            dashRecBody.innerHTML = dRecHtml;
        }
    }

    const dashDepBody = document.getElementById("manif-dash-depenses-breakdown");
    if (dashDepBody) {
        const keys = Object.keys(totalDepList);
        if (keys.length === 0) {
            dashDepBody.innerHTML = `<tr><td colspan="2" style="text-align: center; color: var(--text-muted); padding: 12px;">Aucune dépense</td></tr>`;
        } else {
            let dDepHtml = '';
            keys.forEach(k => {
                const safeKey = k.replace(/'/g, "\\'");
                dDepHtml += `
                    <tr class="category-expense-row" style="cursor: pointer;" onmouseenter="showCategoryExpensesPopover(event, '${safeKey}')" onmouseleave="hideCategoryExpensesPopover()" onclick="showCategoryExpensesPopover(event, '${safeKey}')">
                        <td style="font-weight: 500; display: flex; align-items: center; justify-content: space-between;">
                            <span>${k}</span>
                            <i data-lucide="info" style="width: 14px; height: 14px; color: var(--primary); opacity: 0.8; margin-left: 6px;"></i>
                        </td>
                        <td style="text-align: right; font-weight: 600; color: var(--danger);">${totalDepList[k].toFixed(2)} €</td>
                    </tr>
                `;
            });
            dashDepBody.innerHTML = dDepHtml;
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    }

    // Render Expenses Chart (Doughnut / Pie)
    const ctxCanvas = document.getElementById("manif-dash-expenses-chart");
    const emptyPlaceholder = document.getElementById("manif-dash-expenses-chart-empty");
    
    if (ctxCanvas) {
        // Destroy existing instance to prevent hover bugs
        if (manifestationChartInstance) {
            manifestationChartInstance.destroy();
            manifestationChartInstance = null;
        }

        if (typeof Chart === 'undefined') {
            console.warn("Chart.js is not loaded. Skipping manifestation chart rendering.");
            if (emptyPlaceholder) emptyPlaceholder.style.display = "block";
            return;
        }

        const labels = Object.keys(totalDepList);
        const dataValues = labels.map(k => totalDepList[k]);
        
        if (labels.length === 0 || grandTotalDep === 0) {
            ctxCanvas.style.display = "none";
            if (emptyPlaceholder) emptyPlaceholder.style.display = "block";
        } else {
            ctxCanvas.style.display = "block";
            if (emptyPlaceholder) emptyPlaceholder.style.display = "none";
            
            manifestationChartInstance = new Chart(ctxCanvas, {
                type: 'doughnut',
                data: {
                    labels: labels,
                    datasets: [{
                        data: dataValues,
                        backgroundColor: [
                            '#ef4444', // Red
                            '#f59e0b', // Amber/Orange
                            '#10b981', // Emerald/Green
                            '#3b82f6', // Blue
                            '#8b5cf6', // Violet
                            '#ec4899', // Pink
                            '#6b7280'  // Gray
                        ],
                        borderWidth: 2,
                        borderColor: '#ffffff'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            display: false
                        },
                        tooltip: {
                            callbacks: {
                                label: function(context) {
                                    const val = context.raw || 0;
                                    const percentage = ((val / grandTotalDep) * 100).toFixed(0);
                                    return ` ${context.label}: ${val.toFixed(2)} € (${percentage}%)`;
                                },
                                afterBody: function(context) {
                                    if (!context || !context[0]) return [];
                                    const label = context[0].label;
                                    const items = (STATE.currentManifCategoryExpenses || {})[label] || [];
                                    if (items.length === 0) return [];
                                    const lines = ["", "Détails :"];
                                    items.forEach(item => {
                                        lines.push(`• ${item.description}: ${Number(item.montant).toFixed(2)} € (${item.paye_a || '--'})`);
                                    });
                                    return lines;
                                }
                            }
                        }
                    },
                    cutout: '65%'
                }
            });
        }
    }

    // 1. Calculate metrics
    let totalRecettesStands = 0;
    receipts.forEach(r => {
        totalRecettesStands += Number(r.montant) || 0;
    });
    
    let totalFondsCaisse = 0;
    stands.forEach(s => {
        totalFondsCaisse += Number(s.fond_de_caisse) || 0;
    });
    
    const beneficeNetGlobal = totalRecettesStands - totalFondsCaisse;
    
    document.getElementById("fete-stands-total-recettes").innerText = totalRecettesStands.toFixed(2) + " €";
    document.getElementById("fete-stands-total-fonds").innerText = totalFondsCaisse.toFixed(2) + " €";
    
    const benefEl = document.getElementById("fete-stands-total-benefice");
    benefEl.innerText = beneficeNetGlobal.toFixed(2) + " €";
    if (beneficeNetGlobal > 0) {
        benefEl.style.color = "var(--secondary)";
    } else if (beneficeNetGlobal < 0) {
        benefEl.style.color = "var(--danger)";
    } else {
        benefEl.style.color = "var(--text-main)";
    }
    
    // 2. Render stands cards
    const standsGrid = document.getElementById("fete-stands-grid");
    if (standsGrid) {
        if (stands.length === 0) {
            standsGrid.innerHTML = `<div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 32px;">Aucun stand enregistré pour cette manifestation.</div>`;
        } else {
            let standsHtml = '';
            stands.forEach(s => {
                let standRec = 0;
                receipts.forEach(r => {
                    if (r.stand_id === s.id) {
                        standRec += Number(r.montant) || 0;
                    }
                });
                const standNet = standRec - Number(s.fond_de_caisse);
                const netColor = standNet > 0 ? "color: var(--secondary);" : (standNet < 0 ? "color: var(--danger);" : "");
                
                const recupererBtn = canWriteFete ? `
                            <button class="btn btn-success btn-sm" onclick="openFeteReceiptModalForStand('${s.id}')" title="Récupérer de l'argent">
                                <i data-lucide="plus" style="width: 14px; height: 14px; margin-right: 4px;"></i> Récupérer
                            </button>` : "";
                const standActions = canWriteFete ? `
                        <div class="stand-card-actions">
                            <button class="btn btn-secondary btn-icon-only btn-sm" onclick="editFeteStand('${s.id}')" title="Modifier">
                                <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
                            </button>
                            <button class="btn btn-secondary btn-icon-only btn-sm" style="color: var(--danger);" onclick="deleteFeteStand('${s.id}')" title="Supprimer">
                                <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                            </button>
                        </div>` : "";
                
                standsHtml += `
                    <div class="stand-card">
                        <div class="stand-card-header">
                            <div class="stand-card-title">${s.nom}</div>
                            ${recupererBtn}
                        </div>
                        <div class="stand-card-metrics">
                            <div class="stand-metric-row">
                                <span class="metric-label">Fond de Caisse :</span>
                                <span class="metric-val">${Number(s.fond_de_caisse).toFixed(2)} €</span>
                            </div>
                            <div class="stand-metric-row">
                                <span class="metric-label">Recettes :</span>
                                <span class="metric-val" style="color: var(--secondary);">${standRec.toFixed(2)} €</span>
                            </div>
                            <div class="stand-metric-row profit">
                                <span class="metric-label">Bénéfice Net :</span>
                                <span class="metric-val" style="${netColor} font-weight: 600;">${standNet.toFixed(2)} €</span>
                            </div>
                        </div>
                        ${standActions}
                    </div>
                `;
            });
            standsGrid.innerHTML = standsHtml;
        }
    }
    
    // 3. Render receipts history table
    const receiptsTable = document.getElementById("fete-receipts-table-body");
    if (receiptsTable) {
        if (receipts.length === 0) {
            receiptsTable.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 24px;">Aucune récupération de caisse enregistrée</td></tr>`;
        } else {
            const sortedRecs = [...receipts].sort((a, b) => new Date(b.date) - new Date(a.date));
            let rTableHtml = '';
            sortedRecs.forEach(r => {
                const stand = STATE.feteRuraleStands.find(s => s.id === r.stand_id);
                const standName = stand ? stand.nom : "Stand inconnu";
                const rMoyen = r.moyen_payement || "Espèces";
                const rMoyenInfo = r.moyen_payement_info ? `<br><small style="color: var(--text-muted); font-size: 0.73rem;"><i data-lucide="info" style="width: 10px; height: 10px; vertical-align: middle;"></i> ${r.moyen_payement_info}</small>` : "";
                let rapReceiptBadge = "";
                if (isTransactionRapproche(r)) {
                    rapReceiptBadge = `<br><span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.35); font-size: 0.73rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 2px; margin-top: 3px;" onclick="toggleFeteReceiptRapproche('${r.id}', event)" title="Recette rapprochée avec la banque (Cliquer pour basculer)"><i data-lucide="check" style="width: 11px; height: 11px; stroke-width: 3;"></i> Rapproché</span>`;
                }
                const receiptActions = canWriteFete ? `
                            <div style="display: flex; gap: 8px;">
                                <button class="btn btn-secondary btn-icon-only btn-sm" onclick="editFeteReceipt('${r.id}')" title="Modifier">
                                    <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
                                </button>
                                <button class="btn btn-secondary btn-icon-only btn-sm" style="color: var(--danger);" onclick="deleteFeteReceipt('${r.id}')" title="Supprimer">
                                    <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                                </button>
                            </div>` : `<span style="color: var(--text-muted);">--</span>`;
                rTableHtml += `
                    <tr>
                        <td>${formatDateFrench(new Date(r.date))}</td>
                        <td style="font-weight: 500;">${standName}</td>
                        <td style="color: var(--secondary); font-weight: 600;">${Number(r.montant).toFixed(2)} €</td>
                        <td>${rMoyen}${rMoyenInfo}${rapReceiptBadge}</td>
                        <td>${r.comment || '<span style="color: var(--text-muted);">--</span>'}</td>
                        <td>
                            ${receiptActions}
                        </td>
                    </tr>
                `;
            });
            receiptsTable.innerHTML = rTableHtml;
        }
    }
    
    // 4. Render expenses table
    const expensesTable = document.getElementById("fete-expenses-table-body");
    if (expensesTable) {
        // Calculate total expenses for the badge
        let sumExpenses = 0;
        expenses.forEach(e => {
            sumExpenses += Math.abs(Number(e.montant)) || 0;
        });
        const expTotalBadge = document.getElementById("fete-expenses-total-badge");
        if (expTotalBadge) {
            expTotalBadge.innerText = `Total : ${sumExpenses.toFixed(2)} €`;
        }
        
        if (expenses.length === 0) {
            expensesTable.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 24px;">Aucune dépense enregistrée</td></tr>`;
        } else {
            const sortField = SORTS.manifestationExpenses.field;
            const sortDirection = SORTS.manifestationExpenses.direction === 'asc' ? 1 : -1;
            const sortedExps = [...expenses].sort((a, b) => {
                let valA, valB;
                if (sortField === 'date') {
                    valA = new Date(a.date);
                    valB = new Date(b.date);
                } else if (sortField === 'montant' || sortField === 'paye') {
                    valA = Math.abs(Number(a[sortField])) || 0;
                    valB = Math.abs(Number(b[sortField])) || 0;
                } else {
                    valA = (a[sortField] || "").toString().toLowerCase();
                    valB = (b[sortField] || "").toString().toLowerCase();
                }
                if (valA < valB) return -1 * sortDirection;
                if (valA > valB) return 1 * sortDirection;
                return 0;
            });
            let expTableHtml = '';
            sortedExps.forEach(e => {
                const paidBadge = e.paye ? 
                    `<span class="badge badge-success" style="cursor: pointer;" onclick="toggleFeteExpensePaid('${e.id}', event)" title="Statut de paiement (Cliquer pour basculer)">Payé</span>` : 
                    `<span class="badge badge-danger" style="cursor: pointer;" onclick="toggleFeteExpensePaid('${e.id}', event)" title="Statut de paiement (Cliquer pour basculer)">À payer</span>`;

                let rapBadge = "";
                if (isTransactionRapproche(e)) {
                    rapBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.35); font-size: 0.75rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 3px;" onclick="toggleFeteExpenseRapproche('${e.id}', event)" title="Dépense rapprochée avec la banque (Cliquer pour basculer)"><i data-lucide="check" style="width: 12px; height: 12px; stroke-width: 3;"></i> Rapproché</span>`;
                }
                    
                const scanBtn = e.scan ? 
                    `<img class="table-thumbnail" src="${e.scan}" width="32" height="32" loading="lazy" decoding="async" alt="Scan justificatif" onclick="openFeteImageViewer('${e.description.replace(/'/g, "\\'")}', '${e.scan}')" title="Voir le scan">` : 
                    `<span class="table-no-thumbnail">Aucun</span>`;
                    
                const catObj = STATE.categories.find(c => c.id === e.categorie);
                const catLabel = catObj ? catObj.libelle : (e.categorie ? e.categorie.charAt(0).toUpperCase() + e.categorie.slice(1) : "Autre");
                    
                const expenseActions = canWriteFete ? `
                            <div style="display: flex; gap: 8px;">
                                <button class="btn btn-secondary btn-icon-only btn-sm" onclick="editFeteExpense('${e.id}')" title="Modifier">
                                    <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
                                </button>
                                <button class="btn btn-secondary btn-icon-only btn-sm" style="color: var(--danger);" onclick="deleteFeteExpense('${e.id}')" title="Supprimer">
                                    <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                                </button>
                            </div>` : `<span style="color: var(--text-muted);">--</span>`;
                let chequeBadge = "";
                if (e.moyen_payement === "Chèque" || e.num_cheque) {
                    const numStr = e.num_cheque ? ` n° ${e.num_cheque}` : "";
                    const isEnc = !!e.cheque_encaisse;
                    const badgeBg = isEnc ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)";
                    const badgeColor = isEnc ? "#10b981" : "#d97706";
                    const badgeBorder = isEnc ? "rgba(16, 185, 129, 0.3)" : "rgba(245, 158, 11, 0.3)";
                    const iconName = isEnc ? "check-square" : "square";
                    const statusText = isEnc ? "Encaissé" : "Non encaissé";

                    chequeBadge = `<br><span class="badge" style="background: ${badgeBg}; color: ${badgeColor}; border: 1px solid ${badgeBorder}; margin-top: 3px; font-size: 0.73rem; font-weight: 600; cursor: pointer;" onclick="toggleFeteExpenseChequeEncaisse('${e.id}', event)" title="Chèque : Cliquer pour cocher/décocher l'encaissement">💳 ${numStr || 'N° non répertorié'} • <i data-lucide="${iconName}" style="width: 11px; height: 11px; vertical-align: middle; margin-right: 2px;"></i> ${statusText}</span>`;
                }

                const cleanDesc = (e.description || "").replace(/^\[Déduction Réserve\]\s*/i, "").trim();
                const expAmount = Math.abs(Number(e.montant) || 0).toFixed(2);
                const expMoyenInfo = e.moyen_payement_info ? `<br><small style="color: var(--text-muted); font-size: 0.73rem;"><i data-lucide="info" style="width: 10px; height: 10px; vertical-align: middle;"></i> ${e.moyen_payement_info}</small>` : "";

                expTableHtml += `
                    <tr>
                        <td>${formatDateFrench(new Date(e.date))}</td>
                        <td style="font-weight: 500;">${cleanDesc}</td>
                        <td>${catLabel}</td>
                        <td>${e.paye_a || '--'}</td>
                        <td style="color: var(--danger); font-weight: 600;">${expAmount} €</td>
                        <td>${e.moyen_payement}${chequeBadge}${expMoyenInfo}</td>
                        <td>
                            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                                ${paidBadge}
                                ${rapBadge}
                            </div>
                        </td>
                        <td>${scanBtn}</td>
                        <td>
                            ${expenseActions}
                        </td>
                    </tr>
                `;
            });
            expensesTable.innerHTML = expTableHtml;
        }
    }
    
    // 5. Render partners grid
    const partnersGrid = document.getElementById("fete-partners-grid");
    if (partnersGrid) {
        if (partners.length === 0) {
            partnersGrid.innerHTML = `<div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 32px;">Aucun partenaire enregistré.</div>`;
        } else {
            let partnersHtml = '';
            partners.forEach(p => {
                const paidBadge = p.paye ? 
                    `<span class="badge badge-success">Financement Reçu</span>` : 
                    `<span class="badge badge-warning">Promesse en attente</span>`;

                let rapPartnerBadge = "";
                if (isTransactionRapproche(p)) {
                    rapPartnerBadge = `<span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.35); font-size: 0.73rem; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 2px;" onclick="toggleFetePartnerRapproche('${p.id}', event)" title="Sponsoring rapproché avec la banque (Cliquer pour basculer)"><i data-lucide="check" style="width: 11px; height: 11px; stroke-width: 3;"></i> Rapproché</span>`;
                }
                    
                const logoContent = p.logo ? 
                    `<img class="partner-logo-img" src="${p.logo}" width="70" height="70" loading="lazy" decoding="async" alt="Logo partenaire" onclick="openFeteImageViewer('${p.entreprise.replace(/'/g, "\\'")}', '${p.logo}')" style="cursor: pointer; max-width: 100%; max-height: 100%; object-fit: contain;" title="Agrandir le logo">` : 
                    `<div class="partner-logo-placeholder">${p.entreprise.charAt(0)}</div>`;
                    
                const partnerActions = canWriteFete ? `
                        <div class="partner-actions">
                            <button class="btn btn-secondary btn-icon-only btn-sm" onclick="editFetePartner('${p.id}')" title="Modifier">
                                <i data-lucide="edit-3" style="width: 12px; height: 12px;"></i>
                            </button>
                            <button class="btn btn-secondary btn-icon-only btn-sm" style="color: var(--danger);" onclick="deleteFetePartner('${p.id}')" title="Supprimer">
                                <i data-lucide="trash-2" style="width: 12px; height: 12px;"></i>
                            </button>
                        </div>` : "";
                partnersHtml += `
                    <div class="partner-card">
                        ${partnerActions}
                        <div class="partner-logo-container">
                            ${logoContent}
                        </div>
                        <div class="partner-name">${p.entreprise}</div>
                        <div class="partner-contact">Contact: ${p.contact}</div>
                        <div class="partner-details">
                            <div class="partner-detail-row">
                                <span class="lbl">Suivi par :</span>
                                <span class="val">${p.suivi_par}</span>
                            </div>
                            <div class="partner-detail-row">
                                <span class="lbl">Sponsoring :</span>
                                <span class="val" style="color: var(--secondary); font-weight: 600;">${Number(p.montant_sponsoring).toFixed(2)} €</span>
                            </div>
                            <div class="partner-detail-row">
                                <span class="lbl">Moyen :</span>
                                <span class="val">${p.moyen_payement}${p.moyen_payement_info ? ` (${p.moyen_payement_info})` : ''}</span>
                            </div>
                            <div style="text-align: center; margin-top: 8px; display: flex; align-items: center; justify-content: center; gap: 6px; flex-wrap: wrap;">
                                ${paidBadge}
                                ${rapPartnerBadge}
                            </div>
                        </div>
                    </div>
                `;
            });
            partnersGrid.innerHTML = partnersHtml;
        }
    }
    
    safeCreateIcons();
}

// ============================================================================
// --- 16. PERIOD SELECTION HELPERS ---
// ============================================================================
function initPeriod() {
    if (!STATE.currentPeriod) {
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth(); // 0-indexed: 9 is October
        if (month >= 9) { // October - December
            STATE.currentPeriod = `${year}-${year+1}`;
        } else { // January - September
            STATE.currentPeriod = `${year-1}-${year}`;
        }
    }
    updatePeriodDisplay();
}

function changePeriod(direction) {
    const parts = STATE.currentPeriod.split('-');
    const startYear = parseInt(parts[0]) + direction;
    const endYear = parseInt(parts[1]) + direction;
    
    // Limit to reasonable bounds
    if (startYear < 2018 || startYear > 2030) return;
    
    STATE.currentPeriod = `${startYear}-${endYear}`;
    
    // Reset tennis week start date to the beginning of the selected period (October 1st)
    currentWeekStartDate = getMonday(new Date(startYear, 9, 1));
    
    saveState();
    updatePeriodDisplay();
    refreshAllViews();
}

function updatePeriodDisplay() {
    const el = document.getElementById("global-period-display");
    if (el) {
        const parts = STATE.currentPeriod.split('-');
        el.innerText = `${parts[0]} / ${parts[1]}`;
    }
}

function getDefaultDateForCurrentPeriod() {
    const todayStr = formatDate(new Date());
    if (isDateInPeriod(todayStr, STATE.currentPeriod)) {
        return todayStr;
    }
    const parts = (STATE.currentPeriod || "").split('-');
    if (parts.length === 2) {
        const startYear = parseInt(parts[0]);
        return `${startYear}-10-15`;
    }
    return todayStr;
}

function isDateInPeriod(dateStr, period) {
    if (!dateStr) return false;
    const d = new Date(dateStr);
    const parts = period.split('-');
    const startYear = parseInt(parts[0]);
    const endYear = parseInt(parts[1]);
    
    const start = new Date(startYear, 9, 1); // October 1st (month 9)
    const end = new Date(endYear, 8, 30, 23, 59, 59); // September 30th (month 8)
    
    return d >= start && d <= end;
}

function getPeriodMonthIndex(d) {
    const m = d.getMonth(); // 0-11
    // October is index 0, November is index 1, ..., September is index 11
    if (m >= 9) {
        return m - 9;
    } else {
        return m + 3;
    }
}

// --- LOGO PERSONALIZATION HELPERS ---
function initLogo() {
    const logoUrl = localStorage.getItem("foyer_logo_url") || "logo.png?v=8.43";
    const logoOpacityVal = localStorage.getItem("foyer_logo_opacity") !== null ? 
        Number(localStorage.getItem("foyer_logo_opacity")) : 0.05;
        
    renderLogo(logoUrl, logoOpacityVal);
    updateLogoControls(logoUrl, logoOpacityVal);
    
    // Initialize cotisation input value
    const cotInput = document.getElementById("settings-cotisation-amount");
    if (cotInput) {
        cotInput.value = getCotisationAmount();
    }
    
    // Initialize emitter settings
    initEmitterSettings();
}

function renderLogo(logoUrl, opacity) {
    const isDefault = !logoUrl || logoUrl.includes("logo.png") || logoUrl.includes("logo-sm.png") || logoUrl.includes("logo-192.png");
    const smUrl = isDefault ? "logo-sm.png?v=8.43" : logoUrl;
    const mdUrl = isDefault ? "logo-192.png?v=8.43" : logoUrl;

    const sidebarLogo = document.getElementById("sidebar-logo");
    if (sidebarLogo) sidebarLogo.src = smUrl;

    const mobileHeaderLogo = document.getElementById("mobile-header-logo");
    if (mobileHeaderLogo) mobileHeaderLogo.src = smUrl;

    const loginLogo = document.getElementById("login-logo-img");
    if (loginLogo) loginLogo.src = mdUrl;
    
    const watermark = document.getElementById("main-bg-watermark");
    if (watermark) {
        if (window.innerWidth <= 768) {
            watermark.style.backgroundImage = 'none';
            watermark.style.display = 'none';
        } else {
            watermark.style.display = 'block';
            watermark.style.backgroundImage = `url('${logoUrl}')`;
            watermark.style.opacity = opacity;
        }
    }
}

function updateLogoControls(logoUrl, opacity) {
    const opacityRange = document.getElementById("logo-opacity-range");
    if (opacityRange) opacityRange.value = Math.round(opacity * 100);
    
    const opacityValue = document.getElementById("logo-opacity-value");
    if (opacityValue) opacityValue.innerText = Math.round(opacity * 100) + "%";
    
    const fileName = document.getElementById("logo-file-name");
    if (fileName) {
        if (logoUrl.startsWith("data:")) {
            fileName.innerText = "Image personnalisée";
        } else {
            fileName.innerText = logoUrl;
        }
    }
}

function handleLogoUpload(e) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    const file = e.target.files[0];
    if (!file) return;
    
    if (isCloudDb()) {
        const fileName = document.getElementById("logo-file-name");
        if (fileName) fileName.innerText = "Téléversement...";
        
        uploadFileToStorage(file, 'logo')
            .then(url => {
                return db.collection("settings").doc("app").set({ foyer_logo_url: url }, { merge: true });
            }).catch(err => {
                console.error("Logo upload failed:", err);
                alert("Échec du téléversement du logo : " + err.message);
                initLogo();
            });
    } else {
        const reader = new FileReader();
        reader.onload = function(evt) {
            const dataUrl = evt.target.result;
            
            localStorage.setItem("foyer_logo_url", dataUrl);
            
            const opacity = localStorage.getItem("foyer_logo_opacity") !== null ? 
                Number(localStorage.getItem("foyer_logo_opacity")) : 0.05;
            renderLogo(dataUrl, opacity);
            updateLogoControls(dataUrl, opacity);
        };
        reader.readAsDataURL(file);
    }
}

function updateLogoOpacityFromRange(val) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    const opacity = Number(val) / 100;
    localStorage.setItem("foyer_logo_opacity", opacity);
    
    const logoUrl = localStorage.getItem("foyer_logo_url") || "logo.png?v=8.43";
    renderLogo(logoUrl, opacity);
    
    const opacityValue = document.getElementById("logo-opacity-value");
    if (opacityValue) opacityValue.innerText = val + "%";
    
    if (isCloudDb()) {
        db.collection("settings").doc("app").set({ foyer_logo_opacity: opacity }, { merge: true })
            .catch(err => console.error("Failed to sync logo opacity:", err));
    }
}

function resetLogoSettings() {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    localStorage.removeItem("foyer_logo_url");
    localStorage.removeItem("foyer_logo_opacity");
    
    if (isCloudDb()) {
        db.collection("settings").doc("app").set({ 
            foyer_logo_url: "", 
            foyer_logo_opacity: 0.05 
        }, { merge: true })
        .then(() => initLogo())
        .catch(err => {
            console.error("Failed to reset Cloud settings:", err);
            initLogo();
        });
    } else {
        initLogo();
    }
}

// --- MEMBERSHIP COTISATION HELPERS ---
function getCotisationAmount() {
    const val = localStorage.getItem("foyer_cotisation_amount");
    return val !== null ? Number(val) : 20.00;
}

function saveCotisationAmountSetting(val) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    const amount = Number(val) || 20.00;
    localStorage.setItem("foyer_cotisation_amount", amount);
    if (isCloudDb()) {
        db.collection("settings").doc("app").set({ foyer_cotisation_amount: amount }, { merge: true })
            .catch(err => console.error("Failed to sync cotisation amount:", err));
    }
}

// --- MENU TABS VISIBILITY HELPERS (SIDEBAR CUSTOMIZATION) ---
const CONFIGURABLE_MENU_TABS = [
    { id: "dashboard", label: "Tableau de bord", icon: "layout-dashboard", description: "Vue d'ensemble, graphiques et alertes" },
    { id: "adherents", label: "Adhérents", icon: "users", description: "Gestion des membres et cotisations" },
    { id: "tennis", label: "Réservation Tennis", icon: "calendar", description: "Planning hebdomadaire du court de tennis" },
    { id: "salle", label: "Salle des Fêtes", icon: "building-2", description: "Planning annuel des réservations de salle" },
    { id: "comptabilite", label: "Comptabilité", icon: "dollar-sign", description: "Recettes, dépenses et suivi bancaire" },
    { id: "factures", label: "Factures", icon: "receipt", description: "Création de factures (AAMMJJHHMM) et historique" },
    { id: "bilan", label: "Bilan Financier", icon: "bar-chart-3", description: "Synthèse annuelle par catégorie" },
    { id: "manifestations", label: "Manifestations", icon: "sparkles", description: "Événements et Fête Rurale" },
    { id: "reserve", label: "Boissons & Réserve", icon: "beer", description: "Suivi des stocks et alertes boissons" },
    { id: "investissements", label: "Investissements", icon: "trending-up", description: "Achats de matériel et équipements" },
    { id: "notes", label: "Réunions & Notes", icon: "file-text", description: "Comptes-rendus et notes internes" }
];

function normalizeHiddenTabsList(rawList) {
    if (!Array.isArray(rawList)) return [];
    const allowedIds = new Set(CONFIGURABLE_MENU_TABS.map(t => t.id));
    const seen = new Set();
    const cleaned = [];
    rawList.forEach(item => {
        const id = String(item || "").trim();
        if (id && id !== "settings" && allowedIds.has(id) && !seen.has(id)) {
            seen.add(id);
            cleaned.push(id);
        }
    });
    return cleaned;
}

function getHiddenTabsList() {
    if (Array.isArray(STATE.hiddenTabs)) {
        return STATE.hiddenTabs;
    }
    try {
        const stored = localStorage.getItem("foyer_hidden_tabs");
        if (stored) {
            const parsed = JSON.parse(stored);
            STATE.hiddenTabs = normalizeHiddenTabsList(parsed);
            return STATE.hiddenTabs;
        }
    } catch (e) {
        console.warn("Erreur lecture foyer_hidden_tabs:", e);
    }
    STATE.hiddenTabs = [];
    return STATE.hiddenTabs;
}

function isTabGloballyHidden(tabId) {
    if (!tabId || tabId === "settings") return false;
    return getHiddenTabsList().includes(tabId);
}

function initMenuTabsVisibility() {
    getHiddenTabsList();
    renderSettingsMenuTabsList();
    applyPermissionsToUI();
}

async function persistHiddenTabs(hiddenList) {
    const normalized = normalizeHiddenTabsList(hiddenList);
    STATE.hiddenTabs = normalized;
    localStorage.setItem("foyer_hidden_tabs", JSON.stringify(normalized));

    renderSettingsMenuTabsList();
    applyPermissionsToUI();
    renderDashboard();

    if (isCloudDb()) {
        try {
            await db.collection("settings").doc("app").set({ foyer_hidden_tabs: normalized }, { merge: true });
        } catch (err) {
            console.error("Erreur synchronisation visibilité des onglets:", err);
        }
    }
}

async function toggleMenuTabVisibility(tabId, isVisible) {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        renderSettingsMenuTabsList();
        return;
    }
    if (!tabId || tabId === "settings") return;

    const currentHidden = new Set(getHiddenTabsList());
    if (isVisible) {
        currentHidden.delete(tabId);
    } else {
        currentHidden.add(tabId);
    }
    await persistHiddenTabs(Array.from(currentHidden));
}

async function resetMenuTabsVisibility() {
    if (isCloudDb() && STATE.currentUserProfile) {
        alert("Action réservée à l'administrateur maître.");
        return;
    }
    await persistHiddenTabs([]);
}

function renderSettingsMenuTabsList() {
    const grid = document.getElementById("settings-menu-tabs-grid");
    if (!grid) return;

    const hiddenSet = new Set(getHiddenTabsList());
    const totalCount = CONFIGURABLE_MENU_TABS.length;
    const activeCount = totalCount - hiddenSet.size;

    const counterEl = document.getElementById("settings-menu-tabs-counter");
    if (counterEl) {
        counterEl.textContent = `${activeCount} / ${totalCount} onglet${activeCount > 1 ? "s" : ""} actif${activeCount > 1 ? "s" : ""}`;
    }

    const resetBtn = document.getElementById("btn-reset-menu-tabs");
    if (resetBtn) {
        resetBtn.disabled = hiddenSet.size === 0;
        resetBtn.style.opacity = hiddenSet.size === 0 ? "0.55" : "1";
    }

    let html = "";
    CONFIGURABLE_MENU_TABS.forEach(tab => {
        const isVisible = !hiddenSet.has(tab.id);
        const inputId = `toggle-menu-tab-${tab.id}`;
        html += `
            <label class="menu-tab-toggle-card ${isVisible ? "" : "is-hidden"}" for="${inputId}">
                <div class="menu-tab-toggle-info">
                    <span class="menu-tab-toggle-icon" aria-hidden="true">
                        <i data-lucide="${tab.icon}"></i>
                    </span>
                    <div class="menu-tab-toggle-text">
                        <div class="menu-tab-toggle-title">${tab.label}</div>
                        <div class="menu-tab-toggle-desc">${tab.description}</div>
                    </div>
                </div>
                <div class="menu-tab-toggle-control">
                    <span class="menu-tab-status-pill ${isVisible ? "is-visible" : "is-masked"}">${isVisible ? "Affiché" : "Masqué"}</span>
                    <span class="menu-tab-switch">
                        <input type="checkbox" role="switch" id="${inputId}" ${isVisible ? "checked" : ""} aria-label="Afficher l'onglet ${tab.label} dans le menu" onchange="toggleMenuTabVisibility('${tab.id}', this.checked)">
                        <span class="menu-tab-switch-slider"></span>
                    </span>
                </div>
            </label>
        `;
    });

    // Always-visible Settings card (locked to prevent accidental lockout)
    html += `
        <div class="menu-tab-toggle-card is-locked" title="L'onglet Paramètres reste toujours actif afin de pouvoir réactiver vos onglets à tout moment">
            <div class="menu-tab-toggle-info">
                <span class="menu-tab-toggle-icon" aria-hidden="true">
                    <i data-lucide="settings"></i>
                </span>
                <div class="menu-tab-toggle-text">
                    <div class="menu-tab-toggle-title">Paramètres / Supabase</div>
                    <div class="menu-tab-toggle-desc">Toujours visible pour l'administrateur</div>
                </div>
            </div>
            <div class="menu-tab-toggle-control">
                <span class="menu-tab-status-pill is-locked">Requis</span>
                <span class="menu-tab-switch">
                    <input type="checkbox" role="switch" checked disabled aria-label="Paramètres toujours actif">
                    <span class="menu-tab-switch-slider"></span>
                </span>
            </div>
        </div>
    `;

    grid.innerHTML = html;
    safeCreateIcons();
}

function applyDashboardLinkedCardsVisibility(profile) {
    const cards = document.querySelectorAll("#tab-dashboard .metric-card[data-linked-tab]");
    cards.forEach(card => {
        const linkedTab = card.getAttribute("data-linked-tab");
        const hiddenGlobally = isTabGloballyHidden(linkedTab);
        const hiddenByProfile = !!(profile && isCloudDb() && getPermForTab(profile, linkedTab) === "masqué");
        card.style.display = (hiddenGlobally || hiddenByProfile) ? "none" : "";
    });
    const manifExpenseBtn = document.getElementById("btn-dashboard-manif-expense");
    if (manifExpenseBtn) {
        const hiddenGlobally = isTabGloballyHidden("manifestations");
        const canWriteManif = hasWritePermission("manifestations");
        if (hiddenGlobally || !canWriteManif) {
            manifExpenseBtn.style.setProperty("display", "none", "important");
        } else {
            manifExpenseBtn.style.removeProperty("display");
        }
    }
}

// ============================================================================
// --- SUPABASE QUOTAS & STORAGE MONITOR (PLAN GRATUIT) ---
// ============================================================================
const SUPABASE_FREE_QUOTAS = {
    dbBytes: 500 * 1024 * 1024,       // 500 Mo
    storageBytes: 1024 * 1024 * 1024, // 1 Go
    mau: 50000                        // 50 000 utilisateurs actifs / mois
};

const QUOTA_TABLE_LABELS = {
    transactions: "Transactions (Comptabilité)",
    adherents: "Adhérents",
    salle_reservations: "Salle des Fêtes",
    manifestations: "Manifestations",
    fete_rurale_expenses: "Dépenses Manifestations / Fête",
    fete_rurale_receipts: "Recettes Manifestations / Fête",
    fete_rurale_stands: "Stands Manifestations",
    fete_rurale_partners: "Partenaires Manifestations",
    produits: "Boissons & Réserve",
    investissements: "Investissements",
    reservations: "Réservations Tennis",
    notes: "Réunions & Notes",
    categories: "Catégories Comptables",
    profiles: "Profils Utilisateurs",
    settings: "Paramètres Application",
    evolution_notes: "Notes d'Évolution",
    shared_equipments: "Matériel Partagé",
    partner_associations: "Associations Partenaires"
};

const QUOTA_SQL_SCRIPT = `-- ============================================================================
-- Fonction RPC Supabase : Suivi exact des Quotas (Plan Gratuit)
-- À exécuter une seule fois dans Supabase Dashboard -> SQL Editor
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_supabase_quota_usage()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_db_bytes bigint := 0;
    v_public_bytes bigint := 0;
    v_storage_bytes bigint := 0;
    v_storage_files bigint := 0;
    v_total_users bigint := 0;
    v_monthly_active_users bigint := 0;
    v_tables jsonb := '[]'::jsonb;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification requise';
    END IF;

    SELECT pg_database_size(current_database()) INTO v_db_bytes;

    SELECT
        COALESCE(SUM(pg_total_relation_size(c.oid)), 0),
        COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'table', c.relname,
                    'bytes', pg_total_relation_size(c.oid),
                    'rows', COALESCE(s.n_live_tup, 0)
                )
                ORDER BY pg_total_relation_size(c.oid) DESC
            ),
            '[]'::jsonb
        )
    INTO v_public_bytes, v_tables
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind = 'r';

    BEGIN
        SELECT
            COALESCE(SUM(
                CASE
                    WHEN (metadata->>'size') ~ '^[0-9]+$' THEN (metadata->>'size')::bigint
                    ELSE 0
                END
            ), 0),
            COUNT(*)
        INTO v_storage_bytes, v_storage_files
        FROM storage.objects;
    EXCEPTION WHEN OTHERS THEN
        v_storage_bytes := 0;
        v_storage_files := 0;
    END;

    BEGIN
        SELECT
            COUNT(*),
            COUNT(*) FILTER (WHERE last_sign_in_at >= date_trunc('month', now()))
        INTO v_total_users, v_monthly_active_users
        FROM auth.users;
    EXCEPTION WHEN OTHERS THEN
        v_total_users := 0;
        v_monthly_active_users := 0;
    END;

    RETURN jsonb_build_object(
        'db_bytes', v_db_bytes,
        'public_bytes', v_public_bytes,
        'storage_bytes', v_storage_bytes,
        'storage_files', v_storage_files,
        'total_users', v_total_users,
        'monthly_active_users', v_monthly_active_users,
        'tables', v_tables,
        'measured_at', now()
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_supabase_quota_usage() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_supabase_quota_usage() TO authenticated;

NOTIFY pgrst, 'reload schema';`;

const QUOTA_STATE = {
    loading: false,
    mode: "idle", // "exact" | "setup_required" | "local" | "idle"
    lastFetchedAt: null,
    data: null,
    error: null
};

function formatBytesFR(bytes) {
    const val = Math.max(0, Number(bytes) || 0);
    if (val >= 1024 * 1024 * 1024) {
        return (val / (1024 * 1024 * 1024)).toFixed(2).replace(".", ",") + " Go";
    }
    if (val >= 1024 * 1024) {
        const mb = val / (1024 * 1024);
        return (mb >= 100 ? mb.toFixed(0) : mb.toFixed(1)).replace(".", ",") + " Mo";
    }
    if (val >= 1024) {
        return (val / 1024).toFixed(1).replace(".", ",") + " Ko";
    }
    return Math.round(val) + " o";
}

function getQuotaSeverity(pct) {
    if (pct >= 85) return "danger";
    if (pct >= 70) return "warning";
    return "ok";
}

function escapeQuotaHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

async function fetchSupabaseQuotaUsage(force = false) {
    if (QUOTA_STATE.loading) return;
    const now = Date.now();
    if (!force && QUOTA_STATE.lastFetchedAt && (now - QUOTA_STATE.lastFetchedAt) < 60000 && QUOTA_STATE.mode === "exact" && QUOTA_STATE.data) {
        renderSupabaseQuotaPanel();
        return;
    }

    QUOTA_STATE.loading = true;
    QUOTA_STATE.error = null;
    const refreshBtn = document.getElementById("btn-refresh-quotas");
    if (refreshBtn) {
        refreshBtn.disabled = true;
    }

    try {
        if (dbMode === "supabase" && window.supabaseClient && getCurrentUser()) {
            const { data, error } = await window.supabaseClient.rpc("get_supabase_quota_usage");
            if (!error && data && typeof data === "object") {
                QUOTA_STATE.mode = "exact";
                QUOTA_STATE.data = data;
                QUOTA_STATE.error = null;
                QUOTA_STATE.lastFetchedAt = Date.now();
            } else {
                QUOTA_STATE.mode = "setup_required";
                QUOTA_STATE.data = null;
                QUOTA_STATE.error = error ? (error.message || JSON.stringify(error)) : "Réponse RPC vide.";
                QUOTA_STATE.lastFetchedAt = Date.now();
            }
        } else {
            QUOTA_STATE.mode = "local";
            QUOTA_STATE.data = null;
            QUOTA_STATE.error = null;
            QUOTA_STATE.lastFetchedAt = Date.now();
        }
    } catch (err) {
        console.warn("Erreur lecture quotas Supabase:", err);
        QUOTA_STATE.mode = dbMode === "supabase" ? "setup_required" : "local";
        QUOTA_STATE.data = null;
        QUOTA_STATE.error = err && err.message ? err.message : String(err);
        QUOTA_STATE.lastFetchedAt = Date.now();
    } finally {
        QUOTA_STATE.loading = false;
        if (refreshBtn) {
            refreshBtn.disabled = false;
        }
        renderSupabaseQuotaPanel();
        if (typeof renderDashboard === "function") {
            renderDashboard();
        }
    }
}

function renderSupabaseQuotaPanel() {
    const cardsGrid = document.getElementById("quota-cards-grid");
    const healthBadge = document.getElementById("quota-health-badge");
    const modeBanner = document.getElementById("quota-mode-banner");
    const errorDetailEl = document.getElementById("quota-rpc-error-detail");
    const subtitleEl = document.getElementById("quota-panel-subtitle");
    const tablesDetails = document.getElementById("quota-tables-details");
    const tablesTbody = document.getElementById("quota-tables-tbody");
    const tablesMeta = document.getElementById("quota-tables-summary-meta");
    const billingLink = document.getElementById("link-supabase-billing-usage");
    const sqlEditorLink = document.getElementById("link-supabase-sql-editor");

    const ref = (STATE.supabaseConfig && STATE.supabaseConfig.projectRef) || "";
    if (billingLink) {
        billingLink.href = ref
            ? `https://supabase.com/dashboard/project/${encodeURIComponent(ref)}/settings/billing/usage`
            : "https://supabase.com/dashboard/projects";
    }
    if (sqlEditorLink) {
        sqlEditorLink.href = ref
            ? `https://supabase.com/dashboard/project/${encodeURIComponent(ref)}/sql/new`
            : "https://supabase.com/dashboard/projects";
    }

    if (!cardsGrid) return;

    const isExact = QUOTA_STATE.mode === "exact" && QUOTA_STATE.data;
    const isSetupRequired = QUOTA_STATE.mode === "setup_required";
    const isLocal = QUOTA_STATE.mode === "local";

    if (modeBanner) {
        modeBanner.style.display = isSetupRequired ? "flex" : "none";
    }
    if (errorDetailEl) {
        if (isSetupRequired && QUOTA_STATE.error) {
            errorDetailEl.style.display = "block";
            errorDetailEl.textContent = `Détail Supabase : ${QUOTA_STATE.error}`;
        } else {
            errorDetailEl.style.display = "none";
            errorDetailEl.textContent = "";
        }
    }

    if (!isExact) {
        cardsGrid.style.display = isSetupRequired ? "none" : "grid";
        if (tablesDetails) tablesDetails.style.display = "none";

        if (isLocal) {
            cardsGrid.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 18px; color: var(--text-muted); font-size: 0.88rem;">Application en <strong>Mode Local</strong>. Connectez Supabase Cloud pour afficher les quotas réels.</div>`;
            if (healthBadge) {
                healthBadge.className = "quota-health-badge is-neutral";
                healthBadge.textContent = "Mode Local";
            }
            if (subtitleEl) {
                subtitleEl.innerHTML = `Connectez Supabase Cloud pour mesurer en temps réel la taille de votre base PostgreSQL et de votre stockage fichiers.`;
            }
        } else if (isSetupRequired) {
            cardsGrid.innerHTML = "";
            if (healthBadge) {
                healthBadge.className = "quota-health-badge is-warning";
                healthBadge.textContent = "Activation SQL requise";
            }
            if (subtitleEl) {
                subtitleEl.innerHTML = `Aucune estimation n'est affichée : activez la fonction SQL ci-dessous (1 seule fois) pour lire directement les mesures <strong>exactes</strong> de Supabase.`;
            }
        } else {
            cardsGrid.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 18px; color: var(--text-muted); font-size: 0.88rem;">Chargement des mesures exactes depuis Supabase...</div>`;
            if (healthBadge) {
                healthBadge.className = "quota-health-badge is-neutral";
                healthBadge.textContent = "Chargement...";
            }
        }
        safeCreateIcons();
        return;
    }

    cardsGrid.style.display = "grid";
    if (tablesDetails) tablesDetails.style.display = "block";

    const data = QUOTA_STATE.data;
    const dbBytes = Number(data.db_bytes || 0);
    const publicBytes = Number(data.public_bytes || 0);
    const storageBytes = Number(data.storage_bytes || 0);
    const storageFiles = Number(data.storage_files || 0);
    const mau = Number(data.monthly_active_users || 0);
    const totalUsers = Number(data.total_users || 0);

    const dbPct = Math.min(100, (dbBytes / SUPABASE_FREE_QUOTAS.dbBytes) * 100);
    const storagePct = Math.min(100, (storageBytes / SUPABASE_FREE_QUOTAS.storageBytes) * 100);
    const mauPct = Math.min(100, (mau / SUPABASE_FREE_QUOTAS.mau) * 100);

    const dbSev = getQuotaSeverity(dbPct);
    const storageSev = getQuotaSeverity(storagePct);
    const mauSev = getQuotaSeverity(mauPct);

    const worstPct = Math.max(dbPct, storagePct, mauPct);
    const overallSev = getQuotaSeverity(worstPct);

    if (healthBadge) {
        if (overallSev === "danger") {
            healthBadge.className = "quota-health-badge is-danger";
            healthBadge.textContent = "🚨 Action requise : libérer de la place";
        } else if (overallSev === "warning") {
            healthBadge.className = "quota-health-badge is-warning";
            healthBadge.textContent = "⚠️ Espace à surveiller";
        } else {
            healthBadge.className = "quota-health-badge is-ok";
            healthBadge.textContent = "✓ Mesure exacte Supabase • Quotas OK";
        }
    }

    if (subtitleEl) {
        const timeStr = QUOTA_STATE.lastFetchedAt
            ? new Date(QUOTA_STATE.lastFetchedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
            : "";
        subtitleEl.innerHTML = `Mesure réelle PostgreSQL &amp; Storage Supabase relevée à <strong>${timeStr}</strong>. Alerte automatique dès <strong>70%</strong> (attention) et <strong>85%</strong> (libérer de la place).`;
    }

    const dbRemaining = Math.max(0, SUPABASE_FREE_QUOTAS.dbBytes - dbBytes);
    const storageRemaining = Math.max(0, SUPABASE_FREE_QUOTAS.storageBytes - storageBytes);

    const dbAdvice = dbSev === "danger"
        ? "Critique : archiver & nettoyer d'anciens exercices"
        : dbSev === "warning"
            ? "À surveiller : préparer un archivage Excel"
            : `${formatBytesFR(dbRemaining)} libres (dont ${formatBytesFR(publicBytes)} vos tables)`;

    const storageAdvice = storageSev === "danger"
        ? "Critique : supprimer des pièces jointes lourdes"
        : storageSev === "warning"
            ? "À surveiller : compresser ou trier les justificatifs"
            : `${formatBytesFR(storageRemaining)} libres • ${storageFiles} fichier${storageFiles > 1 ? "s" : ""}`;

    const mauAdvice = `${totalUsers} compte${totalUsers > 1 ? "s" : ""} enregistré${totalUsers > 1 ? "s" : ""} au total`;

    const fmtPct = (p) => (p > 0 && p < 0.1 ? "< 0,1%" : `${p.toFixed(1).replace(".", ",")}%`);

    cardsGrid.innerHTML = `
        <div class="quota-card is-${dbSev}">
            <div class="quota-card-top">
                <div class="quota-card-title">
                    <i data-lucide="database"></i>
                    <span>Base de données</span>
                </div>
                <span class="quota-pct-pill is-${dbSev}">${fmtPct(dbPct)}</span>
            </div>
            <div class="quota-card-values">
                <span class="quota-card-used">${formatBytesFR(dbBytes)}</span>
                <span class="quota-card-limit">/ 500 Mo</span>
            </div>
            <div class="quota-progress-track" role="progressbar" aria-valuenow="${Math.round(dbPct)}" aria-valuemin="0" aria-valuemax="100" aria-label="Utilisation base de données">
                <div class="quota-progress-fill is-${dbSev}" style="width: ${Math.max(dbPct, dbBytes > 0 ? 1.5 : 0).toFixed(2)}%;"></div>
            </div>
            <div class="quota-card-meta">
                <span>${dbAdvice}</span>
            </div>
        </div>

        <div class="quota-card is-${storageSev}">
            <div class="quota-card-top">
                <div class="quota-card-title">
                    <i data-lucide="folder-archive"></i>
                    <span>Stockage fichiers</span>
                </div>
                <span class="quota-pct-pill is-${storageSev}">${fmtPct(storagePct)}</span>
            </div>
            <div class="quota-card-values">
                <span class="quota-card-used">${formatBytesFR(storageBytes)}</span>
                <span class="quota-card-limit">/ 1 Go</span>
            </div>
            <div class="quota-progress-track" role="progressbar" aria-valuenow="${Math.round(storagePct)}" aria-valuemin="0" aria-valuemax="100" aria-label="Utilisation stockage fichiers">
                <div class="quota-progress-fill is-${storageSev}" style="width: ${Math.max(storagePct, storageBytes > 0 ? 1.5 : 0).toFixed(2)}%;"></div>
            </div>
            <div class="quota-card-meta">
                <span>${storageAdvice}</span>
            </div>
        </div>

        <div class="quota-card is-${mauSev}">
            <div class="quota-card-top">
                <div class="quota-card-title">
                    <i data-lucide="users"></i>
                    <span>Utilisateurs actifs (mois)</span>
                </div>
                <span class="quota-pct-pill is-${mauSev}">${fmtPct(mauPct)}</span>
            </div>
            <div class="quota-card-values">
                <span class="quota-card-used">${mau.toLocaleString("fr-FR")}</span>
                <span class="quota-card-limit">/ 50 000</span>
            </div>
            <div class="quota-progress-track" role="progressbar" aria-valuenow="${Math.round(mauPct)}" aria-valuemin="0" aria-valuemax="100" aria-label="Utilisateurs actifs mensuels">
                <div class="quota-progress-fill is-${mauSev}" style="width: ${Math.max(mauPct, mau > 0 ? 1.5 : 0).toFixed(2)}%;"></div>
            </div>
            <div class="quota-card-meta">
                <span>${mauAdvice}</span>
            </div>
        </div>
    `;

    // Render per-table breakdown
    if (tablesTbody) {
        const tables = Array.isArray(data.tables) ? data.tables : [];
        const totalPublic = tables.reduce((acc, t) => acc + (Number(t.bytes) || 0), 0);
        if (tablesMeta) {
            tablesMeta.textContent = `${tables.length} table${tables.length > 1 ? "s" : ""} • ${formatBytesFR(totalPublic)}`;
        }
        if (tables.length === 0) {
            tablesTbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted);">Aucune donnée de table disponible</td></tr>`;
        } else {
            let rowsHtml = "";
            tables.forEach(t => {
                const tblName = String(t.table || "");
                const label = QUOTA_TABLE_LABELS[tblName] || tblName;
                const b = Number(t.bytes) || 0;
                const r = Number(t.rows) || 0;
                const share = totalPublic > 0 ? (b / totalPublic) * 100 : 0;
                rowsHtml += `
                    <tr>
                        <td>
                            <div style="font-weight: 600; color: var(--text-main);">${escapeQuotaHtml(label)}</div>
                            <div style="font-size: 0.72rem; font-family: monospace; color: var(--text-muted);">${escapeQuotaHtml(tblName)}</div>
                        </td>
                        <td style="text-align: right; font-variant-numeric: tabular-nums;">${r.toLocaleString("fr-FR")}</td>
                        <td style="text-align: right; font-weight: 600; font-variant-numeric: tabular-nums;">${formatBytesFR(b)}</td>
                        <td style="text-align: center;">
                            <div class="quota-table-bar-wrap" title="${share.toFixed(1)}%">
                                <div class="quota-table-bar-fill" style="width: ${Math.min(100, Math.max(share, b > 0 ? 2 : 0)).toFixed(1)}%;"></div>
                            </div>
                        </td>
                    </tr>
                `;
            });
            tablesTbody.innerHTML = rowsHtml;
        }
    }

    safeCreateIcons();
}

function openQuotaSqlModal() {
    const textarea = document.getElementById("quota-sql-preview");
    if (textarea) textarea.value = QUOTA_SQL_SCRIPT;
    openModal("modal-quota-sql");
    safeCreateIcons();
}

async function copyQuotaSqlToClipboard() {
    try {
        await navigator.clipboard.writeText(QUOTA_SQL_SCRIPT);
        alert("Script SQL copié dans le presse-papiers !");
    } catch (e) {
        const textarea = document.getElementById("quota-sql-preview");
        if (textarea) {
            textarea.select();
            document.execCommand("copy");
            alert("Script SQL copié !");
        }
    }
}

async function verifyQuotaSqlAndRefresh() {
    if (dbMode !== "supabase" || !window.supabaseClient) {
        alert("Supabase n'est pas connecté.");
        return;
    }
    await fetchSupabaseQuotaUsage(true);
    if (QUOTA_STATE.mode === "exact") {
        closeModal("modal-quota-sql");
        alert("Mesure exacte activée ! Les quotas réels PostgreSQL, Storage et Utilisateurs Supabase sont maintenant affichés.");
    } else {
        const extra = QUOTA_STATE.error ? `\n\nDétail Supabase : ${QUOTA_STATE.error}` : "";
        alert("La fonction `public.get_supabase_quota_usage()` n'a pas encore été détectée dans Supabase. Collez et exécutez le script dans Supabase SQL Editor (bouton Run) puis réessayez." + extra);
    }
}

function hasWritePermission(tabId) {
    if (!isCloudDb()) return true;
    const profile = STATE.currentUserProfile;
    if (!profile) return true; // Master admin has full access
    const perm = getPermForTab(profile, tabId);
    return perm === "lecture/ecriture";
}

// Map to handle legacy permission keys stored under old names
const PERM_KEY_ALIASES = {
    "compta": "comptabilite",
    "fete-rurale": "manifestations",
    "boissons": "reserve",
    "meetings": "notes"
};

function getPermForTab(profile, tabId) {
    if (!profile || !profile.permissions) return "lecture/ecriture";
    if (profile.permissions[tabId] !== undefined) return profile.permissions[tabId];
    
    // Check canonical target key if tabId is a legacy key
    const canonicalKey = PERM_KEY_ALIASES[tabId];
    if (canonicalKey && profile.permissions[canonicalKey] !== undefined) {
        return profile.permissions[canonicalKey];
    }
    
    // Check legacy source key if tabId is a canonical key
    for (const [oldKey, newKey] of Object.entries(PERM_KEY_ALIASES)) {
        if (newKey === tabId && profile.permissions[oldKey] !== undefined) {
            return profile.permissions[oldKey];
        }
    }
    return "lecture/ecriture";
}

function applyPermissionsToUI() {
    const profile = STATE.currentUserProfile;
    // Real sidebar tab IDs (excluding settings which is admin-only)
    const tabs = ["dashboard", "adherents", "tennis", "salle", "comptabilite", "factures", "bilan", "manifestations", "reserve", "investissements", "notes"];
    
    // Update sidebar profile name and login/logout button display
    const profileNameSpan = document.getElementById("sidebar-profile-name");
    const logoutBtn = document.getElementById("btn-sidebar-logout");
    const loginBtn = document.getElementById("btn-sidebar-login");
    const curUser = getCurrentUser();

    if (profileNameSpan) {
        if (profile && profile.name) {
            profileNameSpan.innerText = profile.name + " — ";
        } else if (isCloudDb() && curUser) {
            profileNameSpan.innerText = "Admin — ";
        } else {
            profileNameSpan.innerText = "";
        }
    }

    if (curUser) {
        if (logoutBtn) logoutBtn.style.display = "flex";
        if (loginBtn) loginBtn.style.display = "none";
    } else {
        if (logoutBtn) logoutBtn.style.display = "none";
        if (loginBtn && isCloudDb()) loginBtn.style.display = "flex";
    }
    
    // Master admin or local mode: restore everything except globally hidden menu tabs
    if (!profile || !isCloudDb()) {
        tabs.forEach(tabId => {
            const hiddenGlobally = isTabGloballyHidden(tabId);
            const link = document.querySelector(`.nav-item[data-tab="${tabId}"]`);
            if (link) link.parentElement.style.display = hiddenGlobally ? "none" : "";
            
            const tabPane = document.getElementById(`tab-${tabId}`);
            if (tabPane) {
                const actions = tabPane.querySelectorAll("button, .btn, input[type='submit']");
                actions.forEach(el => el.style.removeProperty("display"));
            }
            if (tabId === "tennis") {
                const slots = document.querySelectorAll(".calendar-slot");
                slots.forEach(s => {
                    s.style.removeProperty("cursor");
                    s.style.removeProperty("opacity");
                });
            }
        });
        
        // Show settings tab for admin
        const settingsLink = document.querySelector('.nav-item[data-tab="settings"]');
        if (settingsLink) settingsLink.parentElement.style.display = "";
        
        const adminOnlyPanels = document.querySelectorAll("#tab-settings .glass-panel");
        adminOnlyPanels.forEach(panel => {
            panel.style.display = "";
        });

        applyDashboardLinkedCardsVisibility(null);

        // Redirect if active tab is globally hidden (e.g., on startup or live sync)
        const activeTabPane = document.querySelector(".tab-pane.active");
        if (activeTabPane) {
            const activeTabId = activeTabPane.id.replace("tab-", "");
            if (activeTabId !== "settings" && isTabGloballyHidden(activeTabId)) {
                const firstVisibleLink = Array.from(document.querySelectorAll(".nav-item")).find(link => {
                    const tId = link.getAttribute("data-tab");
                    return tId === "settings" || !isTabGloballyHidden(tId);
                });
                if (firstVisibleLink) {
                    firstVisibleLink.click();
                }
            }
        }
        return;
    }
    
    // Restricted profile: hide settings tab entirely
    const settingsLink = document.querySelector('.nav-item[data-tab="settings"]');
    if (settingsLink) settingsLink.parentElement.style.display = "none";
    
    // Restricted profile: hide/show tabs and buttons
    tabs.forEach(tabId => {
        const perm = getPermForTab(profile, tabId);
        const hiddenGlobally = isTabGloballyHidden(tabId);
        
        // Hide/show sidebar links
        const link = document.querySelector(`.nav-item[data-tab="${tabId}"]`);
        if (link) {
            if (perm === "masqué" || hiddenGlobally) {
                link.parentElement.style.display = "none";
            } else {
                link.parentElement.style.display = "";
            }
        }
        
        // Hide modification controls in page content
        const tabPane = document.getElementById(`tab-${tabId}`);
        if (tabPane) {
            const actions = tabPane.querySelectorAll("button, .btn, input[type='submit'], select[onchange], input[onchange]");
            actions.forEach(el => {
                const onclick = el.getAttribute("onclick") || "";
                const text = el.innerText.toLowerCase();
                
                const isWriteAction = 
                    text.includes("ajouter") || 
                    text.includes("modifier") || 
                    text.includes("supprimer") || 
                    text.includes("enregistrer") || 
                    text.includes("créer") || 
                    text.includes("importer") || 
                    text.includes("sauvegarder") ||
                    text.includes("récupérer") ||
                    text.includes("nouveau") ||
                    text.includes("nouvel") ||
                    text.includes("nouvelle") ||
                    onclick.includes("add") || 
                    onclick.includes("edit") || 
                    onclick.includes("delete") || 
                    onclick.includes("save") || 
                    onclick.includes("reset") ||
                    onclick.includes("import") ||
                    onclick.includes("open") ||
                    onclick.includes("book") ||
                    onclick.includes("cancel") ||
                    onclick.includes("toggle") ||
                    onclick.includes("adjust") ||
                    onclick.includes("create") ||
                    (el.title && (
                        el.title.toLowerCase().includes("modifier") ||
                        el.title.toLowerCase().includes("supprimer") ||
                        el.title.toLowerCase().includes("ajouter") ||
                        el.title.toLowerCase().includes("récupérer")
                    )) ||
                    (el.tagName === "BUTTON" && !el.classList.contains("nav-item") && !onclick.includes("toggleSort") && !onclick.includes("closeModal") && !onclick.includes("changePeriod") && !onclick.includes("changeWeek") && !onclick.includes("changeSalleYear") && !onclick.includes("setSalleYear") && !onclick.includes("show") && !onclick.includes("downloadFacturePDF") && !onclick.includes("exportCurrentTabToExcel") && !onclick.includes("openFeteImageViewer"));
                    
                if (isWriteAction) {
                    if (perm === "lecture seule") {
                        el.style.setProperty("display", "none", "important");
                    } else {
                        el.style.removeProperty("display");
                    }
                }
            });
            
            // Special disable styling for Tennis slot cell clicks
            if (tabId === "tennis") {
                const slots = tabPane.querySelectorAll(".calendar-slot");
                slots.forEach(s => {
                    if (perm === "lecture seule") {
                        s.style.setProperty("cursor", "default", "important");
                        s.style.setProperty("opacity", "0.7", "important");
                    } else {
                        s.style.removeProperty("cursor");
                        s.style.removeProperty("opacity");
                    }
                });
            }
        }
    });
    
    applyDashboardLinkedCardsVisibility(profile);

    // Redirect active masked tab to first visible tab
    const activeTabPane = document.querySelector(".tab-pane.active");
    if (activeTabPane) {
        const activeTabId = activeTabPane.id.replace("tab-", "");
        const perm = getPermForTab(profile, activeTabId);
        if (perm === "masqué" || activeTabId === "settings" || isTabGloballyHidden(activeTabId)) {
            const firstVisibleLink = Array.from(document.querySelectorAll(".nav-item")).find(link => {
                const tId = link.getAttribute("data-tab");
                if (tId === "settings") return false;
                if (isTabGloballyHidden(tId)) return false;
                const p = getPermForTab(profile, tId);
                return p !== "masqué";
            });
            if (firstVisibleLink) {
                firstVisibleLink.click();
            }
        }
    }
}

// ============================================================================
// --- SUPABASE AUTHENTICATION INTEGRATION & HELPERS ---
// ============================================================================

async function supabaseAuthProvisionUser(email, password, name = "") {
    const config = STATE.supabaseConfig || DEFAULT_SUPABASE_CONFIG;
    if (!config || !config.url || !config.anonKey) {
        return { success: false, error: "Configuration Supabase manquante." };
    }
    try {
        const res = await fetch(`${config.url}/auth/v1/signup`, {
            method: "POST",
            headers: {
                "apikey": config.anonKey,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email: email.trim().toLowerCase(),
                password: password,
                data: { name: name || email }
            })
        });
        const data = await res.json();
        if (res.status === 200 || res.status === 201) {
            return { success: true, created: true, user: data.user || data };
        }
        if (res.status === 422 || (data && (data.error_code === "user_already_exists" || (data.msg && data.msg.includes("already"))))) {
            return { success: true, alreadyExists: true, user: data };
        }
        return { success: false, error: data.msg || data.message || `Erreur HTTP ${res.status}` };
    } catch (err) {
        console.error("supabaseAuthProvisionUser error:", err);
        return { success: false, error: err.message };
    }
}

async function supabaseAuthUpdatePassword(email, oldPassword, newPassword) {
    const config = STATE.supabaseConfig || DEFAULT_SUPABASE_CONFIG;
    if (!config || !config.url || !config.anonKey) return { success: false, error: "Configuration Supabase manquante" };
    try {
        const tokenRes = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
            method: "POST",
            headers: {
                "apikey": config.anonKey,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email: email.trim().toLowerCase(),
                password: oldPassword
            })
        });
        const tokenData = await tokenRes.json();
        if (tokenRes.status === 200 && tokenData.access_token) {
            const updateRes = await fetch(`${config.url}/auth/v1/user`, {
                method: "PUT",
                headers: {
                    "apikey": config.anonKey,
                    "Authorization": `Bearer ${tokenData.access_token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    password: newPassword
                })
            });
            const updateData = await updateRes.json();
            if (updateRes.status === 200) {
                return { success: true, updated: true };
            }
            return { success: false, error: updateData.msg || updateData.message };
        } else {
            // If token with oldPassword failed, attempt direct signup / provision with new password
            const provRes = await supabaseAuthProvisionUser(email, newPassword);
            return provRes;
        }
    } catch (err) {
        console.error("supabaseAuthUpdatePassword error:", err);
        return { success: false, error: err.message };
    }
}

async function supabaseAuthDisableUser(email, password) {
    const config = STATE.supabaseConfig || DEFAULT_SUPABASE_CONFIG;
    if (!config || !config.url || !config.anonKey) return;
    try {
        const tokenRes = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
            method: "POST",
            headers: {
                "apikey": config.anonKey,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email: email.trim().toLowerCase(),
                password: password
            })
        });
        const tokenData = await tokenRes.json();
        if (tokenRes.status === 200 && tokenData.access_token) {
            const scrambled = "REVOKED_" + Math.random().toString(36).substring(2) + "_" + Math.random().toString(36).substring(2) + "_" + Date.now();
            await fetch(`${config.url}/auth/v1/user`, {
                method: "PUT",
                headers: {
                    "apikey": config.anonKey,
                    "Authorization": `Bearer ${tokenData.access_token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    password: scrambled
                })
            });
        }
    } catch (err) {
        console.warn("supabaseAuthDisableUser error:", err);
    }
}

async function syncAllProfilesToSupabaseAuth() {
    const profiles = STATE.profiles || [];
    if (profiles.length === 0) {
        alert("Aucun profil utilisateur enregistré à synchroniser pour le moment.");
        return;
    }
    const btn = document.getElementById("btn-sync-profiles-auth");
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i data-lucide="loader" class="spin"></i> Synchronisation en cours...`;
        safeCreateIcons();
    }
    let successCount = 0;
    let errors = [];

    for (const p of profiles) {
        if (!p.email || !p.password) continue;
        const res = await supabaseAuthProvisionUser(p.email, p.password, p.name);
        if (res.success) {
            if (res.alreadyExists) {
                // Ensure password in Auth matches profile password
                await supabaseAuthUpdatePassword(p.email, p.password, p.password);
            }
            successCount++;
        } else {
            errors.push(`${p.name} (${p.email}): ${res.error}`);
        }
    }

    if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<i data-lucide="refresh-cw"></i> Synchroniser vers Supabase Auth`;
        safeCreateIcons();
    }

    if (errors.length === 0) {
        alert(`✅ Succès : Les ${successCount} profil(s) sont parfaitement synchronisés dans la section Authentication (Users) de Supabase !`);
    } else {
        alert(`Synchronisation terminée : ${successCount} profil(s) synchronisé(s).\nErreurs :\n` + errors.join("\n"));
    }
    renderSettingsProfilesList();
}

// ============================================================================
// --- USER PROFILES CRUD & HANDLERS ---
// ============================================================================
function renderSettingsProfilesList() {
    const list = document.getElementById("settings-profiles-list");
    if (!list) return;
    list.innerHTML = "";
    
    const profiles = STATE.profiles || [];
    if (profiles.length === 0) {
        list.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 16px;">Aucun profil utilisateur configuré pour le moment.</td></tr>`;
        return;
    }
    
    profiles.forEach(p => {
        list.innerHTML += `
            <tr>
                <td style="font-weight: 600; color: var(--text-main);">${p.name}</td>
                <td><code style="font-size: 0.85rem; padding: 2px 6px; background: rgba(255,255,255,0.05); border-radius: 4px;">${p.email}</code></td>
                <td>
                    <span class="badge" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.3); font-size: 0.75rem; font-weight: 600; padding: 4px 8px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;" title="Compte géré dans Supabase Authentication">
                        <i data-lucide="shield-check" style="width: 12px; height: 12px;"></i> Actif Auth
                    </span>
                </td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-icon-only btn-sm" onclick="editUserProfile('${p.id}')" title="Modifier le profil">
                            <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only btn-sm" style="color: var(--danger);" onclick="deleteUserProfile('${p.id}')" title="Supprimer et révoquer l'accès">
                            <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });
    safeCreateIcons();
}

function editUserProfile(id) {
    const p = (STATE.profiles || []).find(x => x.id === id);
    if (!p) return;
    
    document.getElementById("profile-id").value = p.id;
    document.getElementById("profile-name").value = p.name;
    
    const emailInput = document.getElementById("profile-email");
    emailInput.value = p.email;
    emailInput.disabled = true; // Email cannot be edited after creation
    
    document.getElementById("profile-password").value = p.password;
    
    document.getElementById("profile-form-title").innerText = "Modifier le Profil - " + p.name;
    document.getElementById("btn-cancel-profile-edit").style.display = "inline-flex";
    
    document.querySelectorAll(".profile-perm-select").forEach(sel => {
        const tab = sel.getAttribute("data-tab");
        sel.value = getPermForTab(p, tab);
    });
}

function cancelProfileEdit() {
    document.getElementById("form-profile").reset();
    document.getElementById("profile-id").value = "";
    
    const emailInput = document.getElementById("profile-email");
    emailInput.disabled = false;
    
    document.getElementById("profile-form-title").innerText = "Ajouter un Profil";
    document.getElementById("btn-cancel-profile-edit").style.display = "none";
    
    document.querySelectorAll(".profile-perm-select").forEach(sel => {
        sel.value = "lecture/ecriture";
    });
}

async function saveUserProfile(e) {
    e.preventDefault();
    const id = document.getElementById("profile-id").value;
    const name = document.getElementById("profile-name").value.trim();
    const email = document.getElementById("profile-email").value.trim();
    const password = document.getElementById("profile-password").value;
    
    if (password.length < 6) {
        alert("Le mot de passe doit contenir au moins 6 caractères.");
        return;
    }
    
    const permissions = {};
    document.querySelectorAll(".profile-perm-select").forEach(sel => {
        permissions[sel.getAttribute("data-tab")] = sel.value;
    });
    
    if (!isCloudDb()) {
        alert("La gestion des profils requiert le mode Supabase / Firebase Cloud.");
        return;
    }
    
    const submitBtn = e.target.querySelector("button[type='submit']");
    
    if (!id) {
        // Create new profile
        if (STATE.profiles && STATE.profiles.some(p => p.email.toLowerCase() === email.toLowerCase())) {
            alert("Un profil avec cette adresse e-mail existe déjà.");
            return;
        }
        
        submitBtn.disabled = true;
        submitBtn.innerText = "Création et synchronisation Supabase...";
        
        const docId = email.toLowerCase().replace(/[^a-z0-9]/g, "_");
        
        if (window.supabaseClient) {
            try {
                // 1. Provision user directly in Supabase Auth (Users dashboard)
                const authRes = await supabaseAuthProvisionUser(email, password, name);
                if (!authRes.success) {
                    console.warn("Supabase Auth notice:", authRes.error);
                }
                
                // 2. Save profile and permissions document (matching PostgreSQL profiles table schema)
                const profileObj = {
                    id: docId,
                    name,
                    email,
                    password,
                    permissions,
                    role: "member"
                };
                await db.collection("profiles").doc(docId).set(profileObj);
                cancelProfileEdit();
                alert(`✅ Profil "${name}" créé avec succès !\nCompte utilisateur enregistré et actif dans Supabase Authentication (Users).`);
            } catch (err) {
                alert("Erreur d'enregistrement Supabase : " + err.message);
                submitBtn.disabled = false;
                submitBtn.innerText = "Enregistrer";
            }
        } else if (window.firebase && firebase.apps && firebase.apps.length) {
            const config = STATE.firebaseConfig || (firebase.apps.length ? firebase.app().options : {});
            const secondaryApp = firebase.initializeApp(config, "SecondaryApp" + Date.now());
            
            secondaryApp.auth().createUserWithEmailAndPassword(email, password)
                .then(() => {
                    const profileObj = {
                        id: docId,
                        name,
                        email,
                        password,
                        permissions
                    };
                    db.collection("profiles").doc(docId).set(profileObj)
                        .then(() => {
                            secondaryApp.delete();
                            cancelProfileEdit();
                            alert("Profil créé avec succès !");
                        })
                        .catch(err => {
                            alert("Erreur d'enregistrement Firestore : " + err.message);
                            secondaryApp.delete();
                            submitBtn.disabled = false;
                            submitBtn.innerText = "Enregistrer";
                        });
                })
                .catch(err => {
                    alert("Erreur de création de compte d'accès : " + err.message);
                    secondaryApp.delete();
                    submitBtn.disabled = false;
                    submitBtn.innerText = "Enregistrer";
                });
        }
    } else {
        // Edit existing profile
        const existing = (STATE.profiles || []).find(p => p.id === id);
        if (!existing) return;
        
        submitBtn.disabled = true;
        submitBtn.innerText = "Mise à jour...";
        
        const profileObj = {
            id,
            name,
            email,
            password,
            permissions,
            role: existing.role || "member"
        };

        if (window.supabaseClient) {
            try {
                // Update password in Supabase Auth if modified
                if (password !== existing.password) {
                    await supabaseAuthUpdatePassword(email, existing.password, password);
                } else {
                    // Ensure account exists in Supabase Auth
                    await supabaseAuthProvisionUser(email, password, name);
                }
                await db.collection("profiles").doc(id).set(profileObj);
                cancelProfileEdit();
                alert(`✅ Profil "${name}" mis à jour avec succès !\nSynchronisé avec Supabase Authentication.`);
            } catch (err) {
                alert("Erreur de mise à jour Supabase : " + err.message);
                submitBtn.disabled = false;
                submitBtn.innerText = "Enregistrer";
            }
        } else if (password !== existing.password && window.firebase && firebase.apps && firebase.apps.length) {
            const config = STATE.firebaseConfig || (firebase.apps.length ? firebase.app().options : {});
            const secondaryApp = firebase.initializeApp(config, "SecondaryApp" + Date.now());
            secondaryApp.auth().signInWithEmailAndPassword(email, existing.password)
                .then(userCredential => {
                    userCredential.user.updatePassword(password)
                        .then(() => {
                            updateDocAndFinish();
                        })
                        .catch(err => {
                            alert("Échec de la mise à jour du mot de passe : " + err.message);
                            secondaryApp.delete();
                            submitBtn.disabled = false;
                            submitBtn.innerText = "Enregistrer";
                        });
                })
                .catch(err => {
                    alert("Erreur d'authentification sur le profil pour mise à jour : " + err.message);
                    secondaryApp.delete();
                    submitBtn.disabled = false;
                    submitBtn.innerText = "Enregistrer";
                });
                
            function updateDocAndFinish() {
                db.collection("profiles").doc(id).set(profileObj)
                    .then(() => {
                        secondaryApp.delete();
                        cancelProfileEdit();
                        alert("Profil mis à jour avec succès !");
                    })
                    .catch(err => {
                        alert("Erreur de mise à jour Firestore : " + err.message);
                        secondaryApp.delete();
                        submitBtn.disabled = false;
                        submitBtn.innerText = "Enregistrer";
                    });
            }
        } else {
            db.collection("profiles").doc(id).set(profileObj)
                .then(() => {
                    cancelProfileEdit();
                    alert("Profil mis à jour avec succès !");
                })
                .catch(err => {
                    alert("Erreur de mise à jour : " + err.message);
                    submitBtn.disabled = false;
                    submitBtn.innerText = "Enregistrer";
                });
        }
    }
}

async function deleteUserProfile(id) {
    if (!isCloudDb()) return;
    const p = (STATE.profiles || []).find(x => x.id === id);
    if (!p) return;
    if (!confirm(`Voulez-vous vraiment supprimer le profil "${p.name}" (${p.email}) ?\nSes accès à l'application seront immédiatement révoqués.`)) return;
    
    try {
        if (window.supabaseClient && p.password) {
            await supabaseAuthDisableUser(p.email, p.password);
        }
        await db.collection("profiles").doc(id).delete();
        alert(`Profil "${p.name}" supprimé. Les accès ont été révoqués dans Supabase.`);
    } catch (err) {
        alert("Erreur lors de la suppression : " + err.message);
    }
}

// ============================================================================
// --- EVOLUTION NOTES & APP IDEAS MODULE ---
// ============================================================================
function renderEvolutionNotesList() {
    const list = document.getElementById("settings-evolution-notes-list");
    if (!list) return;
    list.innerHTML = "";

    const notes = STATE.evolutionNotes || [];
    if (notes.length === 0) {
        list.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 24px;">Aucune note ou idée d'évolution enregistrée pour le moment.</td></tr>`;
        return;
    }

    // Sort notes: pending first, then by creation date descending
    const sorted = [...notes].sort((a, b) => {
        if (a.status === 'Fait' && b.status !== 'Fait') return 1;
        if (a.status !== 'Fait' && b.status === 'Fait') return -1;
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });

    sorted.forEach(n => {
        const isDone = n.status === "Fait";
        const statusBadge = isDone ? 
            `<button class="btn btn-sm" onclick="toggleEvolutionNoteStatus('${n.id}')" style="background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.3); font-weight: 600; cursor: pointer;" title="Cliquer pour repasser à faire">✔️ Fait</button>` :
            `<button class="btn btn-sm" onclick="toggleEvolutionNoteStatus('${n.id}')" style="background: rgba(245, 158, 11, 0.15); color: #f59e0b; border: 1px solid rgba(245, 158, 11, 0.3); font-weight: 600; cursor: pointer;" title="Cliquer pour marquer comme fait">⏳ À faire</button>`;

        const textStyle = isDone ? "text-decoration: line-through; color: var(--text-muted);" : "font-weight: 500;";
        const dateStr = n.created_at ? formatDateFrench(new Date(n.created_at)) : "--";

        list.innerHTML += `
            <tr>
                <td>${statusBadge}</td>
                <td><span class="badge badge-primary" style="font-size: 0.8rem;">${n.type || '💡 Idée'}</span></td>
                <td style="${textStyle}">${n.text}</td>
                <td style="color: var(--text-muted); font-size: 0.85rem;">${dateStr}</td>
                <td>
                    <button class="btn btn-secondary btn-icon-only btn-sm" style="color: var(--danger);" onclick="deleteEvolutionNote('${n.id}')" title="Supprimer">
                        <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                    </button>
                </td>
            </tr>
        `;
    });

    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function saveEvolutionNote(e) {
    e.preventDefault();
    const textInput = document.getElementById("evolution-note-text");
    const prioritySelect = document.getElementById("evolution-note-priority");

    const text = textInput ? textInput.value.trim() : "";
    const type = prioritySelect ? prioritySelect.value : "💡 Idée";

    if (!text) return;

    const newNote = {
        id: "note-evo-" + Date.now(),
        text,
        type,
        status: "À faire",
        created_at: new Date().toISOString()
    };

    if (isCloudDb()) {
        db.collection("evolutionNotes").doc(newNote.id).set(newNote)
            .then(() => {
                textInput.value = "";
            })
            .catch(err => alert("Erreur lors de l'enregistrement : " + err.message));
    } else {
        if (!STATE.evolutionNotes) STATE.evolutionNotes = [];
        STATE.evolutionNotes.push(newNote);
        saveState();
        textInput.value = "";
        refreshAllViews();
    }
}

function toggleEvolutionNoteStatus(id) {
    const n = (STATE.evolutionNotes || []).find(item => item.id === id);
    if (!n) return;

    const newStatus = n.status === "Fait" ? "À faire" : "Fait";

    if (isCloudDb()) {
        db.collection("evolutionNotes").doc(id).update({ status: newStatus });
    } else {
        n.status = newStatus;
        saveState();
        refreshAllViews();
    }
}

function deleteEvolutionNote(id) {
    if (!confirm("Voulez-vous vraiment supprimer cette note d'évolution ?")) return;

    if (isCloudDb()) {
        db.collection("evolutionNotes").doc(id).delete();
    } else {
        STATE.evolutionNotes = (STATE.evolutionNotes || []).filter(item => item.id !== id);
        saveState();
        refreshAllViews();
    }
}

// ============================================================================
// --- SHARED EQUIPMENTS (INTER-ASSOCIATIONS) MODULE ---
// ============================================================================
function showAssociationDetailsPopover(e, assoc) {
    let popover = document.getElementById("equipment-popover");
    if (!popover) {
        popover = document.createElement("div");
        popover.id = "equipment-popover";
        popover.className = "category-popover";
        document.body.appendChild(popover);
    }

    let equipsBreakdownHtml = "";
    let allTxList = [];

    (assoc.equipments || []).forEach(eqItem => {
        const netColor = eqItem.pNet >= 0 ? "color: #f59e0b;" : "color: #10b981;";
        const label = eqItem.pNet >= 0 ? "Dû" : "À percevoir";
        equipsBreakdownHtml += `
            <div style="padding: 6px 0; border-bottom: 1px dashed rgba(255,255,255,0.08); font-size: 0.85rem;">
                <div style="display: flex; justify-content: space-between; font-weight: 600; color: var(--text-main);">
                    <span>🎪 ${eqItem.eqNom} (Part ${eqItem.pct}%)</span>
                    <span style="${netColor}">${label} : ${Math.abs(eqItem.pNet).toFixed(2)} €</span>
                </div>
                <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">
                    Total Équipement : Recettes ${eqItem.eqRec.toFixed(2)} € | Dépenses ${eqItem.eqDep.toFixed(2)} € (Net: ${eqItem.eqNet.toFixed(2)} €)
                </div>
            </div>
        `;
        if (eqItem.txList) {
            eqItem.txList.forEach(t => {
                if (!allTxList.some(x => x.id === t.id)) {
                    allTxList.push({ ...t, eqNom: eqItem.eqNom, pct: eqItem.pct });
                }
            });
        }
    });

    let txRowsHtml = "";
    if (allTxList.length === 0) {
        txRowsHtml = `<div style="text-align: center; color: var(--text-muted); font-size: 0.85rem; padding: 8px;">Aucune opération comptable liée.</div>`;
    } else {
        allTxList.forEach(t => {
            const dateStr = formatDateFrench(new Date(t.date_transaction));
            const isRec = t.type_flux === "Recette";
            const amtColor = isRec ? "color: #10b981;" : "color: #ef4444;";
            const prefix = isRec ? "+" : "-";
            const shareAmt = Number(t.montant) * (t.pct / 100);

            txRowsHtml += `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 5px 0; border-bottom: 1px solid rgba(255,255,255,0.06); font-size: 0.8rem;">
                    <div>
                        <div style="font-weight: 500; color: var(--text-main);">${t.description}</div>
                        <div style="font-size: 0.72rem; color: var(--text-muted);">${dateStr} • ${t.eqNom} (${t.pct}%)</div>
                    </div>
                    <div style="text-align: right;">
                        <div style="font-weight: 700; ${amtColor}">
                            ${prefix}${Number(t.montant).toFixed(2)} €
                        </div>
                        <div style="font-size: 0.72rem; color: var(--text-muted);">
                            Quote-part: ${prefix}${shareAmt.toFixed(2)} €
                        </div>
                    </div>
                </div>
            `;
        });
    }

    const netSummaryLabel = assoc.totalNet >= 0 ? `Dû à ${assoc.nom}` : `À percevoir de ${assoc.nom}`;
    const netSummaryColor = assoc.totalNet >= 0 ? "#f59e0b" : "#10b981";

    popover.innerHTML = `
        <div class="popover-header" style="border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 8px; margin-bottom: 10px;">
            <div style="font-weight: 700; font-size: 1rem; color: var(--text-main); display: flex; align-items: center; gap: 6px;">
                <span>🏢 ${assoc.nom}</span>
            </div>
            <div style="font-size: 0.85rem; color: ${netSummaryColor}; font-weight: 700; margin-top: 4px;">
                ${netSummaryLabel} : ${Math.abs(assoc.totalNet).toFixed(2)} €
            </div>
        </div>
        <div style="margin-bottom: 10px;">
            <div style="font-weight: 600; font-size: 0.8rem; color: var(--primary); margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.5px;">Détail par Équipement Partagé</div>
            ${equipsBreakdownHtml}
        </div>
        <div style="font-weight: 600; font-size: 0.8rem; color: var(--primary); margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.5px;">Transactions Concernées (${allTxList.length})</div>
        <div style="max-height: 180px; overflow-y: auto; padding-right: 4px;">
            ${txRowsHtml}
        </div>
    `;

    popover.style.display = "block";

    const mouseX = e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 200);
    const mouseY = e.clientY || (e.touches && e.touches[0] ? e.touches[0].clientY : 200);

    const popoverWidth = 340;
    const popoverHeight = popover.offsetHeight || 280;

    let left = mouseX + 15;
    let top = mouseY - 20;

    if (left + popoverWidth > window.innerWidth - 10) {
        left = mouseX - popoverWidth - 15;
    }
    if (top + popoverHeight > window.innerHeight - 10) {
        top = window.innerHeight - popoverHeight - 10;
    }
    if (left < 10) left = 10;
    if (top < 10) top = 10;

    popover.style.left = left + "px";
    popover.style.top = top + "px";
}
function showEquipmentDetailsPopover(e, eq, recTotal, depTotal, netBalance, txList) {
    let popover = document.getElementById("equipment-popover");
    if (!popover) {
        popover = document.createElement("div");
        popover.id = "equipment-popover";
        popover.className = "category-popover";
        document.body.appendChild(popover);
    }

    let txRowsHtml = "";
    if (!txList || txList.length === 0) {
        txRowsHtml = `<div style="text-align: center; color: var(--text-muted); font-size: 0.85rem; padding: 8px;">Aucune transaction enregistrée pour cet équipement dans la période.</div>`;
    } else {
        txList.forEach(t => {
            const dateStr = formatDateFrench(new Date(t.date_transaction));
            const isRec = t.type_flux === "Recette";
            const amtColor = isRec ? "color: #10b981;" : "color: #ef4444;";
            const prefix = isRec ? "+" : "-";

            txRowsHtml += `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.06); font-size: 0.85rem;">
                    <div>
                        <div style="font-weight: 500; color: var(--text-main);">${t.description}</div>
                        <div style="font-size: 0.75rem; color: var(--text-muted);">${dateStr} • ${t.moyen_payement || 'Comptant'}</div>
                    </div>
                    <div style="font-weight: 700; ${amtColor} font-size: 0.9rem;">
                        ${prefix}${Number(t.montant).toFixed(2)} €
                    </div>
                </div>
            `;
        });
    }

    let partnersBreakdownHtml = "";
    (eq.partners || []).forEach(p => {
        const pct = Number(p.pourcentage) || 0;
        const share = netBalance * (pct / 100);
        const label = share >= 0 ? `Dû à ${p.nom}` : `À percevoir de ${p.nom}`;
        const color = share >= 0 ? "#f59e0b" : "#10b981";
        partnersBreakdownHtml += `
            <div style="display: flex; justify-content: space-between; font-size: 0.8rem; padding: 3px 0; color: var(--text-muted);">
                <span>${label} (${pct}%)</span>
                <span style="font-weight: 700; color: ${color};">${Math.abs(share).toFixed(2)} €</span>
            </div>
        `;
    });

    popover.innerHTML = `
        <div class="popover-header" style="border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 8px; margin-bottom: 10px;">
            <div style="font-weight: 700; font-size: 0.95rem; color: var(--text-main); display: flex; align-items: center; gap: 6px;">
                <span>🎪 ${eq.nom}</span>
            </div>
            <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">
                Recettes: <strong style="color: #10b981;">${recTotal.toFixed(2)} €</strong> | Dépenses: <strong style="color: #ef4444;">${depTotal.toFixed(2)} €</strong>
            </div>
        </div>
        <div style="margin-bottom: 10px;">
            <div style="font-weight: 600; font-size: 0.8rem; color: var(--primary); margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.5px;">Répartition Inter-Associations</div>
            ${partnersBreakdownHtml}
        </div>
        <div style="font-weight: 600; font-size: 0.8rem; color: var(--primary); margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.5px;">Détail des Opérations (${txList ? txList.length : 0})</div>
        <div style="max-height: 180px; overflow-y: auto; padding-right: 4px;">
            ${txRowsHtml}
        </div>
    `;

    popover.style.display = "block";

    const mouseX = e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 200);
    const mouseY = e.clientY || (e.touches && e.touches[0] ? e.touches[0].clientY : 200);

    const popoverWidth = 320;
    const popoverHeight = popover.offsetHeight || 260;

    let left = mouseX + 15;
    let top = mouseY - 20;

    if (left + popoverWidth > window.innerWidth - 10) {
        left = mouseX - popoverWidth - 15;
    }
    if (top + popoverHeight > window.innerHeight - 10) {
        top = window.innerHeight - popoverHeight - 10;
    }
    if (left < 10) left = 10;
    if (top < 10) top = 10;

    popover.style.left = left + "px";
    popover.style.top = top + "px";
}

function renderSettingsPartnerAssocsList() {
    const listBody = document.getElementById("settings-partner-assocs-list");
    if (!listBody) return;
    listBody.innerHTML = "";

    const assocs = STATE.partnerAssociations || [];
    if (assocs.length === 0) {
        listBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 20px;">Aucune association partenaire enregistrée.</td></tr>`;
        return;
    }

    assocs.forEach(a => {
        let detailsHtml = "";
        if (a.contact) detailsHtml += `<div>👤 <strong>Contact:</strong> ${a.contact}</div>`;
        if (a.email) detailsHtml += `<div style="font-size: 0.78rem; color: var(--text-muted);">✉️ <strong>Email:</strong> ${a.email}</div>`;
        if (a.phone) detailsHtml += `<div style="font-size: 0.78rem; color: var(--text-muted);">📞 <strong>Tél:</strong> ${a.phone}</div>`;
        if (a.adresse) detailsHtml += `<div style="font-size: 0.78rem; color: var(--text-muted);">📍 ${a.adresse}</div>`;
        if (a.siret) detailsHtml += `<div style="font-size: 0.75rem; color: var(--primary);">N° ${a.siret}</div>`;
        if (!detailsHtml) detailsHtml = `<span style="color: var(--text-muted); font-size: 0.82rem;">Aucune coordonnée renseignée</span>`;

        listBody.innerHTML += `
            <tr>
                <td style="font-weight: 700;">
                    <i data-lucide="building-2" style="width: 14px; height: 14px; color: var(--primary); vertical-align: middle; margin-right: 6px;"></i>
                    ${a.nom}
                </td>
                <td style="font-size: 0.85rem;">${detailsHtml}</td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-icon-only btn-sm" onclick="editPartnerAssociation('${a.id}')" title="Modifier les coordonnées">
                            <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only btn-sm" style="color: var(--danger);" onclick="deletePartnerAssociation('${a.id}')" title="Supprimer">
                            <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });

    safeCreateIcons();
}

function editPartnerAssociation(id) {
    const a = (STATE.partnerAssociations || []).find(x => x.id === id);
    if (!a) return;

    document.getElementById("partner-assoc-id").value = a.id;
    document.getElementById("partner-assoc-name").value = a.nom;
    document.getElementById("partner-assoc-contact").value = a.contact || "";
    document.getElementById("partner-assoc-email").value = a.email || "";
    const phoneInput = document.getElementById("partner-assoc-phone");
    if (phoneInput) phoneInput.value = a.phone || "";
    document.getElementById("partner-assoc-adresse").value = a.adresse || "";
    document.getElementById("partner-assoc-siret").value = a.siret || "";

    const titleEl = document.getElementById("partner-assoc-form-title");
    if (titleEl) titleEl.innerText = "Modifier l'Association Partenaire";
    const cancelBtn = document.getElementById("btn-cancel-partner-assoc-edit");
    if (cancelBtn) cancelBtn.style.display = "inline-block";
}

function cancelPartnerAssocEdit() {
    document.getElementById("form-partner-assoc").reset();
    document.getElementById("partner-assoc-id").value = "";
    const titleEl = document.getElementById("partner-assoc-form-title");
    if (titleEl) titleEl.innerText = "Ajouter une Association";
    const cancelBtn = document.getElementById("btn-cancel-partner-assoc-edit");
    if (cancelBtn) cancelBtn.style.display = "none";
}

function savePartnerAssociation(e) {
    e.preventDefault();
    const id = document.getElementById("partner-assoc-id").value || "assoc-" + Date.now();
    const nom = document.getElementById("partner-assoc-name").value.trim();
    const contact = document.getElementById("partner-assoc-contact") ? document.getElementById("partner-assoc-contact").value.trim() : "";
    const email = document.getElementById("partner-assoc-email") ? document.getElementById("partner-assoc-email").value.trim() : "";
    const phone = document.getElementById("partner-assoc-phone") ? document.getElementById("partner-assoc-phone").value.trim() : "";
    const adresse = document.getElementById("partner-assoc-adresse") ? document.getElementById("partner-assoc-adresse").value.trim() : "";
    const siret = document.getElementById("partner-assoc-siret") ? document.getElementById("partner-assoc-siret").value.trim() : "";

    if (!nom) return;

    const assocData = { id, nom, contact, email, phone, adresse, siret };

    if (isCloudDb()) {
        db.collection("partnerAssociations").doc(id).set(assocData)
            .then(() => {
                cancelPartnerAssocEdit();
                refreshAllViews();
            })
            .catch(err => alert("Erreur d'enregistrement : " + err.message));
    } else {
        if (!STATE.partnerAssociations) STATE.partnerAssociations = [];
        const index = STATE.partnerAssociations.findIndex(x => x.id === id);
        if (index >= 0) STATE.partnerAssociations[index] = assocData;
        else STATE.partnerAssociations.push(assocData);
        saveState();
        cancelPartnerAssocEdit();
        refreshAllViews();
    }
}

function deletePartnerAssociation(id) {
    if (!confirm("Voulez-vous vraiment supprimer cette association partenaire ?")) return;

    if (isCloudDb()) {
        db.collection("partnerAssociations").doc(id).delete()
            .then(() => refreshAllViews())
            .catch(err => alert("Erreur de suppression : " + err.message));
    } else {
        STATE.partnerAssociations = (STATE.partnerAssociations || []).filter(a => a.id !== id);
        saveState();
        refreshAllViews();
    }
}

function generatePartnerInvoice(assocName) {
    const assocInfo = (STATE.partnerAssociations || []).find(a => (a.nom || "").trim().toLowerCase() === assocName.trim().toLowerCase()) || {
        nom: assocName,
        contact: "",
        email: "",
        phone: "",
        adresse: "",
        siret: ""
    };

    const emitter = getEmitterInfo();
    const currentYear = STATE.currentPeriod || new Date().getFullYear();
    const todayStr = formatDateFrench(new Date());
    const logoSrc = localStorage.getItem("foyer_logo_url") || 'logo.png';

    const sharedEquips = STATE.sharedEquipments || [];
    let equipmentsBreakdown = [];
    let totalAssocRec = 0;
    let totalAssocDep = 0;
    let totalAssocNet = 0;

    sharedEquips.forEach(eq => {
        let eqRec = 0;
        let eqDep = 0;

        STATE.transactions.forEach(t => {
            if (t.equipement_id === eq.id && t.paye && isDateInPeriod(t.date_transaction, STATE.currentPeriod)) {
                const amt = Number(t.montant) || 0;
                if (t.type_flux === "Recette") {
                    eqRec += amt;
                } else {
                    eqDep += amt;
                }
            }
        });

        const eqNet = eqRec - eqDep;
        const partner = (eq.partners || []).find(p => (p.nom || "").trim().toLowerCase() === assocName.trim().toLowerCase());

        if (partner) {
            const pct = Number(partner.pourcentage) || 0;
            const pRec = eqRec * (pct / 100);
            const pDep = eqDep * (pct / 100);
            const pNet = eqNet * (pct / 100);

            totalAssocRec += pRec;
            totalAssocDep += pDep;
            totalAssocNet += pNet;

            equipmentsBreakdown.push({
                eqNom: eq.nom,
                eqDesc: eq.description,
                pct,
                eqRec,
                eqDep,
                eqNet,
                pRec,
                pDep,
                pNet
            });
        }
    });

    let eqRowsHtml = "";
    if (equipmentsBreakdown.length === 0) {
        eqRowsHtml = `<tr><td colspan="6" style="padding: 12px; text-align: center; color: #64748b;">Aucun équipement partagé rattaché à cet exercice.</td></tr>`;
    } else {
        equipmentsBreakdown.forEach(item => {
            const netColor = item.pNet >= 0 ? "#d97706" : "#059669";
            const label = item.pNet >= 0 ? "Dû" : "À percevoir";
            eqRowsHtml += `
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 10px; font-weight: 600; color: #0f172a;">🎪 ${item.eqNom} ${item.eqDesc ? `<br><small style="color: #64748b; font-weight: normal;">${item.eqDesc}</small>` : ''}</td>
                    <td style="padding: 10px; text-align: center; font-weight: 700; color: #475569;">${item.pct}%</td>
                    <td style="padding: 10px; text-align: right; color: #059669; font-weight: 600;">${item.eqRec.toFixed(2)} €</td>
                    <td style="padding: 10px; text-align: right; color: #dc2626; font-weight: 600;">${item.eqDep.toFixed(2)} €</td>
                    <td style="padding: 10px; text-align: right; font-weight: 700; color: #0f172a;">${item.eqNet.toFixed(2)} €</td>
                    <td style="padding: 10px; text-align: right; font-weight: 700; color: ${netColor};">${label}: ${Math.abs(item.pNet).toFixed(2)} €</td>
                </tr>
            `;
        });
    }

    const docTypeLabel = totalAssocNet >= 0 ? "ATTESTATION & DÉCOMPTE DE REVERSEMENT" : "FACTURE & APPEL DE FONDS INTER-ASSOCIATIONS";
    const statusBoxBg = totalAssocNet >= 0 ? "#fef3c7" : "#d1fae5";
    const statusBoxBorder = totalAssocNet >= 0 ? "#f59e0b" : "#10b981";
    const statusBoxTextColor = totalAssocNet >= 0 ? "#92400e" : "#065f46";
    const statusTextHeader = totalAssocNet >= 0 ? `SOLDE NET À REVERSER À L'ASSOCIATION : ${totalAssocNet.toFixed(2)} €` : `SOLDE NET DÛ AU FOYER RURAL : ${Math.abs(totalAssocNet).toFixed(2)} €`;

    const htmlContent = `
        <div style="background: white; color: #0f172a; padding: 28px; border-radius: 8px; font-family: system-ui, -apple-system, sans-serif;">
            <!-- Header with Logo and Emitter Info -->
            <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 20px; border-bottom: 2px solid #4338ca; padding-bottom: 16px; margin-bottom: 20px;">
                <div style="display: flex; align-items: center; gap: 16px; flex: 1; min-width: 280px;">
                    <img src="${logoSrc}" alt="Logo Foyer Rural" style="max-height: 65px; max-width: 130px; object-fit: contain;">
                    <div style="flex: 1; min-width: 0;">
                        <input type="text" id="partner-inv-edit-emitter-nom" value="${emitter.nom}" placeholder="Nom de l'Association" style="font-size: 1.25rem; font-weight: 800; color: #4338ca; border: 1px dashed #cbd5e1; background: transparent; padding: 2px 4px; width: 100%; max-width: 320px; box-sizing: border-box;" />
                        <div>
                            <input type="text" id="partner-inv-edit-emitter-status" value="${emitter.status}" placeholder="Mention légale" style="font-size: 0.8rem; color: #475569; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; width: 100%; max-width: 300px; margin-top: 2px; box-sizing: border-box;" />
                        </div>
                        <div>
                            <input type="text" id="partner-inv-edit-emitter-adresse" value="${emitter.adresse}" placeholder="Adresse du siège" style="font-size: 0.8rem; color: #475569; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; width: 100%; max-width: 300px; margin-top: 2px; box-sizing: border-box;" />
                        </div>
                        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                            <input type="text" id="partner-inv-edit-emitter-email" value="${emitter.email}" placeholder="Email" style="font-size: 0.8rem; color: #475569; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; width: 180px; margin-top: 2px;" />
                            <input type="text" id="partner-inv-edit-emitter-phone" value="${emitter.phone}" placeholder="Tél" style="font-size: 0.8rem; color: #475569; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; width: 110px; margin-top: 2px;" />
                        </div>
                    </div>
                </div>
                <div style="background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px 16px; border-radius: 8px; flex: 1; max-width: 420px; min-width: 290px; box-sizing: border-box; margin-left: auto;">
                    <textarea id="partner-inv-edit-doctype" rows="2" style="font-size: 0.9rem; font-weight: 800; color: #1e1b4b; text-transform: uppercase; border: 1px dashed #cbd5e1; background: transparent; padding: 2px 4px; width: 100%; text-align: right; font-family: inherit; line-height: 1.3; resize: vertical; box-sizing: border-box;">${docTypeLabel}</textarea>
                    <div style="font-size: 0.85rem; color: #1e293b; margin-top: 8px; display: flex; flex-direction: column; gap: 6px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%;">
                            <strong style="color: #475569; white-space: nowrap;">Référence :</strong>
                            <input type="text" id="partner-inv-edit-ref" value="FAC-INTER-${currentYear}-${(assocInfo.nom || assocName).replace(/\s+/g, '-').toUpperCase()}" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; font-weight: 700; text-align: right; padding: 2px 4px; color: #0f172a; font-family: inherit;" />
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%;">
                            <strong style="color: #475569; white-space: nowrap;">Date d'émission :</strong>
                            <input type="text" id="partner-inv-edit-date" value="${todayStr}" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; font-weight: 600; text-align: right; padding: 2px 4px; color: #0f172a; font-family: inherit;" />
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%;">
                            <strong style="color: #475569; white-space: nowrap;">Exercice comptable :</strong>
                            <input type="text" id="partner-inv-edit-year" value="${currentYear}" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; font-weight: 800; text-align: right; padding: 2px 4px; color: #4338ca; font-family: inherit;" />
                        </div>
                    </div>
                </div>
            </div>

            <!-- Recipient Box -->
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 20px;">
                <div style="font-size: 0.72rem; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Association Partenaire Destinataire</div>
                <input type="hidden" id="partner-inv-edit-assoc-id" value="${assocInfo.id || ''}">
                <div style="font-size: 1.1rem; font-weight: 700; color: #0f172a; margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">
                    🏢 <input type="text" id="partner-inv-edit-assoc-nom" value="${assocInfo.nom || assocName}" placeholder="Nom de l'association partenaire" style="border: 1px dashed #cbd5e1; background: transparent; padding: 2px 6px; font-weight: 700; font-family: inherit; font-size: 1.05rem; width: 100%; max-width: 400px; box-sizing: border-box;" />
                </div>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; font-size: 0.83rem; color: #334155;">
                    <div style="display: flex; align-items: center; gap: 4px;">👤 <strong>Contact :</strong> <input type="text" id="partner-inv-edit-assoc-contact" value="${assocInfo.contact || ''}" placeholder="Nom du contact" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; font-family: inherit; font-size: 0.83rem;" /></div>
                    <div style="display: flex; align-items: center; gap: 4px;">✉️ <strong>Email :</strong> <input type="email" id="partner-inv-edit-assoc-email" value="${assocInfo.email || ''}" placeholder="email@exemple.fr" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; font-family: inherit; font-size: 0.83rem;" /></div>
                    <div style="display: flex; align-items: center; gap: 4px;">📞 <strong>Tél :</strong> <input type="text" id="partner-inv-edit-assoc-phone" value="${assocInfo.phone || ''}" placeholder="06 XX XX XX XX" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; font-family: inherit; font-size: 0.83rem;" /></div>
                    <div style="display: flex; align-items: center; gap: 4px;">📍 <strong>Adresse :</strong> <input type="text" id="partner-inv-edit-assoc-adresse" value="${assocInfo.adresse || ''}" placeholder="Adresse complète" style="flex: 1; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; font-family: inherit; font-size: 0.83rem;" /></div>
                    <div style="display: flex; align-items: center; gap: 4px; grid-column: 1 / -1;">🏢 <strong>SIRET / RNA :</strong> <input type="text" id="partner-inv-edit-assoc-siret" value="${assocInfo.siret || ''}" placeholder="SIRET ou W..." style="flex: 1; max-width: 260px; min-width: 0; border: 1px dashed #cbd5e1; background: transparent; padding: 1px 4px; font-family: inherit; font-size: 0.83rem;" /></div>
                </div>
            </div>

            <!-- Table: Summary by Shared Equipment -->
            <h3 style="font-size: 0.95rem; color: #1e1b4b; margin-bottom: 10px; font-weight: 700;">Récapitulatif des Équipements Partagés & Ventilation Quotes-parts (Période : ${currentYear})</h3>
            
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 0.83rem;">
                <thead>
                    <tr style="background: #f1f5f9; color: #334155; text-align: left;">
                        <th style="padding: 10px; border-bottom: 2px solid #cbd5e1;">Équipement Concerné</th>
                        <th style="padding: 10px; text-align: center; border-bottom: 2px solid #cbd5e1;">Quote-part</th>
                        <th style="padding: 10px; text-align: right; border-bottom: 2px solid #cbd5e1;">Total Recettes</th>
                        <th style="padding: 10px; text-align: right; border-bottom: 2px solid #cbd5e1;">Total Dépenses</th>
                        <th style="padding: 10px; text-align: right; border-bottom: 2px solid #cbd5e1;">Net Matériel</th>
                        <th style="padding: 10px; text-align: right; border-bottom: 2px solid #cbd5e1;">Part Partenaire</th>
                    </tr>
                </thead>
                <tbody>
                    ${eqRowsHtml}
                </tbody>
            </table>

            <!-- Summary Status Box -->
            <div style="background: ${statusBoxBg}; border: 2px solid ${statusBoxBorder}; border-radius: 8px; padding: 18px; text-align: center; margin-bottom: 24px;">
                <textarea id="partner-inv-edit-status-header" rows="1" style="font-size: 1.15rem; font-weight: 800; color: ${statusBoxTextColor}; width: 100%; text-align: center; border: 1px dashed #cbd5e1; background: transparent; font-family: inherit; resize: vertical;">${statusTextHeader}</textarea>
                <textarea id="partner-inv-edit-status-desc" rows="1" style="font-size: 0.85rem; color: ${statusBoxTextColor}; width: 100%; text-align: center; border: 1px dashed #cbd5e1; background: transparent; font-family: inherit; margin-top: 4px; resize: vertical;">${totalAssocNet >= 0 ? "Document justificatif de recette à valoir pour la comptabilité de l'association partenaire." : "Document valant facture et pièce justificative de dépense pour la comptabilité de l'association partenaire."}</textarea>
            </div>

            <!-- Payment IBAN Area -->
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 28px;">
                <div style="font-weight: 700; color: #1e1b4b; font-size: 0.85rem; margin-bottom: 4px;">Règlement par virement bancaire (RIB / IBAN du Foyer) :</div>
                <textarea id="partner-inv-edit-emitter-iban" rows="2" placeholder="IBAN & BIC de l'association" style="border: 1px dashed #cbd5e1; background: transparent; padding: 4px 6px; font-size: 0.82rem; width: 100%; font-family: monospace; line-height: 1.4; resize: vertical; box-sizing: border-box;">${emitter.iban}</textarea>
            </div>

            <!-- Signatures area -->
            <div style="display: flex; justify-content: space-between; margin-top: 30px; padding-top: 20px; border-top: 1px dashed #cbd5e1; font-size: 0.85rem; color: #475569;">
                <div>
                    <input type="text" id="partner-inv-edit-sig-foyer" value="Pour le ${emitter.nom}" style="font-weight: 700; border: 1px dashed #cbd5e1; background: transparent; font-family: inherit; width: 260px;" /><br>
                    Le Trésorier / Le Président<br>
                    <small style="color: #94a3b8;">Signature & Cachet</small>
                </div>
                <div style="text-align: right;">
                    <input type="text" id="partner-inv-edit-sig-assoc" value="Pour ${assocInfo.nom || assocName}" style="font-weight: 700; border: 1px dashed #cbd5e1; background: transparent; font-family: inherit; width: 260px; text-align: right;" /><br>
                    Signature & Mention "Bon pour accord"
                </div>
            </div>
        </div>
    `;

    document.getElementById("partner-invoice-printable-content").innerHTML = htmlContent;
    openModal("modal-partner-invoice");
}

function savePartnerInvoiceEdits() {
    if (!hasWritePermission("bilan")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }

    // 1. Save Emitter Info if edited
    const eName = document.getElementById("partner-inv-edit-emitter-nom");
    if (eName) {
        const emitter = {
            nom: eName.value.trim(),
            status: document.getElementById("partner-inv-edit-emitter-status") ? document.getElementById("partner-inv-edit-emitter-status").value.trim() : "",
            adresse: document.getElementById("partner-inv-edit-emitter-adresse") ? document.getElementById("partner-inv-edit-emitter-adresse").value.trim() : "",
            email: document.getElementById("partner-inv-edit-emitter-email") ? document.getElementById("partner-inv-edit-emitter-email").value.trim() : "",
            phone: document.getElementById("partner-inv-edit-emitter-phone") ? document.getElementById("partner-inv-edit-emitter-phone").value.trim() : "",
            siret: document.getElementById("partner-inv-edit-emitter-siret") ? document.getElementById("partner-inv-edit-emitter-siret").value.trim() : "",
            iban: document.getElementById("partner-inv-edit-emitter-iban") ? document.getElementById("partner-inv-edit-emitter-iban").value.trim() : ""
        };
        STATE.emitterInfo = emitter;
        localStorage.setItem("foyer_emitter_info", JSON.stringify(emitter));
        if (isCloudDb()) {
            db.collection("settings").doc("emitter").set(emitter).catch(err => console.error(err));
        }
    }

    // 2. Save Partner Assoc Info if edited
    const aNomEl = document.getElementById("partner-inv-edit-assoc-nom");
    if (aNomEl) {
        const assocId = document.getElementById("partner-inv-edit-assoc-id") ? document.getElementById("partner-inv-edit-assoc-id").value : "";
        const nom = aNomEl.value.trim();
        const contact = document.getElementById("partner-inv-edit-assoc-contact") ? document.getElementById("partner-inv-edit-assoc-contact").value.trim() : "";
        const email = document.getElementById("partner-inv-edit-assoc-email") ? document.getElementById("partner-inv-edit-assoc-email").value.trim() : "";
        const phone = document.getElementById("partner-inv-edit-assoc-phone") ? document.getElementById("partner-inv-edit-assoc-phone").value.trim() : "";
        const adresse = document.getElementById("partner-inv-edit-assoc-adresse") ? document.getElementById("partner-inv-edit-assoc-adresse").value.trim() : "";
        const siret = document.getElementById("partner-inv-edit-assoc-siret") ? document.getElementById("partner-inv-edit-assoc-siret").value.trim() : "";

        if (nom) {
            const id = assocId || "assoc-" + Date.now();
            const assocData = { id, nom, contact, email, phone, adresse, siret };
            if (!STATE.partnerAssociations) STATE.partnerAssociations = [];
            const idx = STATE.partnerAssociations.findIndex(x => x.id === id || (x.nom || "").trim().toLowerCase() === nom.toLowerCase());
            if (idx >= 0) STATE.partnerAssociations[idx] = assocData;
            else STATE.partnerAssociations.push(assocData);

            if (isCloudDb()) {
                db.collection("partnerAssociations").doc(id).set(assocData).catch(err => console.error(err));
            }
        }
    }

    if (dbMode === 'local') {
        saveState();
    }

    closeModal("modal-partner-invoice");
    refreshAllViews();
    alert("Décompte inter-association et coordonnées enregistrés avec succès !");
}

function hideEquipmentDetailsPopover() {
    const popover = document.getElementById("equipment-popover");
    if (popover) {
        popover.style.display = "none";
    }
}

function renderSettingsEquipmentsList() {
    const listBody = document.getElementById("settings-equipments-list");
    if (!listBody) return;
    listBody.innerHTML = "";

    const sharedEquips = STATE.sharedEquipments || [];
    if (sharedEquips.length === 0) {
        listBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 24px;">Aucun équipement partagé enregistré.</td></tr>`;
        return;
    }

    sharedEquips.forEach(eq => {
        const partners = eq.partners || [];
        let partnersBadges = partners.map(p => `<span class="badge badge-primary" style="margin-right: 4px; font-size: 0.8rem;">${p.nom}: ${p.pourcentage}%</span>`).join("");
        if (!partnersBadges) partnersBadges = `<span style="color: var(--text-muted); font-size: 0.85rem;">Aucun partenaire</span>`;

        listBody.innerHTML += `
            <tr>
                <td style="font-weight: 600;">
                    ${eq.nom}
                    ${eq.description ? `<div style="font-size: 0.8rem; font-weight: normal; color: var(--text-muted);">${eq.description}</div>` : ''}
                </td>
                <td>${partnersBadges}</td>
                <td>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-icon-only btn-sm" onclick="editSharedEquipment('${eq.id}')" title="Modifier">
                            <i data-lucide="edit-3" style="width: 14px; height: 14px;"></i>
                        </button>
                        <button class="btn btn-secondary btn-icon-only btn-sm" style="color: var(--danger);" onclick="deleteSharedEquipment('${eq.id}')" title="Supprimer">
                            <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });

    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function addEquipmentPartnerRow(name = "", percentage = 0) {
    const container = document.getElementById("equipment-partners-container");
    if (!container) return;

    const rowId = "partner-row-" + Date.now() + "-" + Math.floor(Math.random() * 1000);
    const row = document.createElement("div");
    row.id = rowId;
    row.style.cssText = "display: flex; gap: 8px; align-items: center;";

    const configuredAssocs = STATE.partnerAssociations || [];
    let assocOptions = `<option value="">-- Sélectionner l'Association --</option>`;
    
    configuredAssocs.forEach(a => {
        const isSel = (a.nom === name) ? "selected" : "";
        assocOptions += `<option value="${a.nom}" ${isSel}>${a.nom}</option>`;
    });

    if (name && !configuredAssocs.some(a => a.nom === name)) {
        assocOptions += `<option value="${name}" selected>${name}</option>`;
    }

    row.innerHTML = `
        <select class="form-control partner-name" required style="flex: 1;">
            ${assocOptions}
        </select>
        <div style="display: flex; align-items: center; gap: 4px; width: 100px;">
            <input type="number" class="form-control partner-pct" placeholder="50" min="1" max="100" value="${percentage || ''}" required style="width: 70px;">
            <span style="font-weight: 700; color: var(--text-muted);">%</span>
        </div>
        <button type="button" class="btn btn-secondary btn-icon-only btn-sm" style="color: var(--danger);" onclick="document.getElementById('${rowId}').remove()">
            <i data-lucide="x" style="width: 14px; height: 14px;"></i>
        </button>
    `;
    container.appendChild(row);
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function saveSharedEquipment(e) {
    e.preventDefault();
    const id = document.getElementById("equipment-id").value;
    const nom = document.getElementById("equipment-name").value.trim();
    const description = document.getElementById("equipment-desc").value.trim();

    if (!nom) return;

    const container = document.getElementById("equipment-partners-container");
    const partnerRows = container ? container.querySelectorAll("div[id^='partner-row-']") : [];
    const partners = [];

    partnerRows.forEach(row => {
        const pName = row.querySelector(".partner-name").value.trim();
        const pPct = Number(row.querySelector(".partner-pct").value) || 0;
        if (pName && pPct > 0) {
            partners.push({ nom: pName, pourcentage: pPct });
        }
    });

    const data = {
        nom,
        description,
        partners
    };

    if (isCloudDb()) {
        if (id) {
            db.collection("sharedEquipments").doc(id).update(data)
                .then(() => {
                    cancelEquipmentEdit();
                    refreshAllViews();
                })
                .catch(err => alert("Erreur d'enregistrement : " + err.message));
        } else {
            const newId = "eq-" + Date.now();
            db.collection("sharedEquipments").doc(newId).set({ id: newId, ...data })
                .then(() => {
                    cancelEquipmentEdit();
                    refreshAllViews();
                })
                .catch(err => alert("Erreur d'enregistrement : " + err.message));
        }
    } else {
        if (id) {
            const idx = (STATE.sharedEquipments || []).findIndex(e => e.id === id);
            if (idx !== -1) STATE.sharedEquipments[idx] = { id, ...data };
        } else {
            const newId = "eq-" + Date.now();
            if (!STATE.sharedEquipments) STATE.sharedEquipments = [];
            STATE.sharedEquipments.push({ id: newId, ...data });
        }
        saveState();
        cancelEquipmentEdit();
        refreshAllViews();
    }
}

function editSharedEquipment(id) {
    const eq = (STATE.sharedEquipments || []).find(item => item.id === id);
    if (!eq) return;

    document.getElementById("equipment-id").value = eq.id;
    document.getElementById("equipment-name").value = eq.nom;
    document.getElementById("equipment-desc").value = eq.description || "";
    document.getElementById("equipment-form-title").innerText = "Modifier l'Équipement Partagé";
    document.getElementById("btn-cancel-equipment-edit").style.display = "inline-block";

    const container = document.getElementById("equipment-partners-container");
    container.innerHTML = "";

    (eq.partners || []).forEach(p => {
        addEquipmentPartnerRow(p.nom, p.pourcentage);
    });
}

function cancelEquipmentEdit() {
    document.getElementById("form-equipment").reset();
    document.getElementById("equipment-id").value = "";
    document.getElementById("equipment-form-title").innerText = "Ajouter un Équipement Partagé";
    document.getElementById("btn-cancel-equipment-edit").style.display = "none";
    document.getElementById("equipment-partners-container").innerHTML = "";
}

function deleteSharedEquipment(id) {
    if (!confirm("Voulez-vous vraiment supprimer cet équipement partagé ?")) return;

    if (isCloudDb()) {
        db.collection("sharedEquipments").doc(id).delete()
            .then(() => refreshAllViews())
            .catch(err => alert("Erreur lors de la suppression : " + err.message));
    } else {
        STATE.sharedEquipments = (STATE.sharedEquipments || []).filter(item => item.id !== id);
        saveState();
        refreshAllViews();
    }
}

// ============================================================================
// --- EXCEL IMPORT / EXPORT MODULE (.XLSX) ---
// ============================================================================

function downloadExcelTemplate() {
    if (typeof XLSX === 'undefined') {
        alert("La bibliothèque Excel (SheetJS) n'est pas encore chargée. Veuillez patienter ou vérifier votre connexion internet.");
        return;
    }

    const wb = XLSX.utils.book_new();

    const headersCompta = [
        "Date (AAAA-MM-JJ)", "Catégorie", "Description",
        "Montant (€)", "Quantité", "Prix Unitaire (€)", "Moyen de Paiement",
        "Statut (Payé/En attente)", "N° de Chèque", "Chèque Encaissé (Oui/Non)",
        "Adhérent (Nom Prénom)", "Manifestation", "Équipement"
    ];

    // 1. Sheet: Dépenses
    const depensesData = [
        headersCompta,
        [
            "2025-03-12", "Buffet / Buvette", "Achat boissons Métro pour Loto",
            "320.00", "1", "320.00", "Carte Bancaire",
            "Payé", "", "Non",
            "", "Loto 2025", ""
        ],
        [
            "2025-05-15", "Entretien & Réparations", "Achat engrais pour court de tennis",
            "85.00", "2", "42.50", "Carte Bancaire",
            "Payé", "", "Non",
            "", "", ""
        ]
    ];
    const wsDepenses = XLSX.utils.aoa_to_sheet(depensesData);

    // 2. Sheet: Recettes
    const recettesData = [
        headersCompta,
        [
            "2025-01-15", "Cotisations Adhérents", "Cotisation annuelle Jean Dupont",
            "20.00", "1", "20.00", "Chèque",
            "Payé", "1234567", "Oui",
            "Jean Dupont", "", ""
        ],
        [
            "2025-04-10", "Subventions Communales", "Subvention communale annuelle",
            "2500.00", "1", "2500.00", "Virement",
            "Payé", "", "Non",
            "", "", ""
        ]
    ];
    const wsRecettes = XLSX.utils.aoa_to_sheet(recettesData);

    // 3. Sheet: Adhérents
    const adhHeaders = [
        "Nom", "Prénom", "Email", "Téléphone", "Adresse",
        "Date d'adhésion (AAAA-MM-JJ)", "Cotisation Réglée (Oui/Non)", "Section"
    ];
    const adhData = [
        adhHeaders,
        ["Dupont", "Jean", "jean.dupont@email.fr", "06 12 34 56 78", "12 Rue du Val, Esnoms", "2025-01-15", "Oui", "Général"]
    ];
    const wsAdh = XLSX.utils.aoa_to_sheet(adhData);

    // 4. Sheet: Manifestations
    const manHeaders = ["Nom Événement", "Date Début (AAAA-MM-JJ)", "Date Fin (AAAA-MM-JJ)", "Description", "Statut (Terminée/En cours)"];
    const manData = [
        manHeaders,
        ["Loto 2025", "2025-03-14", "2025-03-14", "Loto annuel de printemps du Foyer Rural", "Terminée"]
    ];
    const wsMan = XLSX.utils.aoa_to_sheet(manData);

    // 5. Sheet: Investissements
    const invHeaders = [
        "Libellé Matériel", "Date Acquisition (AAAA-MM-JJ)", "Montant Achat (€)",
        "Durée Amortissement (ans)", "État (Neuf/Occasion)", "Moyen de Paiement",
        "N° de Chèque", "Chèque Encaissé (Oui/Non)"
    ];
    const invData = [
        invHeaders,
        ["Réfrigérateur Réserve", "2025-02-10", "450.00", "5", "Neuf", "Chèque", "7654321", "Oui"]
    ];
    const wsInv = XLSX.utils.aoa_to_sheet(invData);

    // Append sheets to workbook
    XLSX.utils.book_append_sheet(wb, wsDepenses, "Dépenses");
    XLSX.utils.book_append_sheet(wb, wsRecettes, "Recettes");
    XLSX.utils.book_append_sheet(wb, wsAdh, "Adhérents");
    XLSX.utils.book_append_sheet(wb, wsMan, "Manifestations");
    XLSX.utils.book_append_sheet(wb, wsInv, "Investissements");

    // Write file
    XLSX.writeFile(wb, "Modele_Historique_Foyer_Rural.xlsx");
}

// --- Helpers for Full Excel Export ---
function autoFitExcelColumns(aoaData) {
    if (!aoaData || aoaData.length === 0) return [];
    const colWidths = [];
    aoaData.forEach(row => {
        if (!Array.isArray(row)) return;
        row.forEach((cell, colIdx) => {
            const str = (cell !== null && cell !== undefined) ? String(cell) : "";
            const lines = str.split("\n");
            let maxLineLen = 0;
            lines.forEach(l => {
                if (l.length > maxLineLen) maxLineLen = l.length;
            });
            const len = Math.min(Math.max(maxLineLen + 3, 10), 65);
            colWidths[colIdx] = Math.max(colWidths[colIdx] || 10, len);
        });
    });
    return colWidths.map(w => ({ wch: w }));
}

function appendSheetWithAutoCols(wb, aoaData, sheetName) {
    const ws = XLSX.utils.aoa_to_sheet(aoaData);
    ws['!cols'] = autoFitExcelColumns(aoaData);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
}

function getPeriodForDate(dateStr) {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = d.getMonth(); // 0 is January, 9 is October
    if (m >= 9) {
        return `${y}-${y + 1}`;
    } else {
        return `${y - 1}-${y}`;
    }
}

function toExcelNum(val) {
    if (val === null || val === undefined || val === "") return 0;
    const n = Number(val);
    return isNaN(n) ? 0 : Math.round(n * 100) / 100;
}

/** Appends Dépenses & Recettes sheets to a workbook, optionally scoped to a period. */
function appendComptaSheetsToWorkbook(wb, options = {}) {
    const headersCompta = [
        "Date (AAAA-MM-JJ)", "Exercice", "Catégorie", "Description / Objet",
        "Montant (€)", "Quantité", "Prix Unitaire (€)", "Moyen de Paiement",
        "Détails / Infos Paiement",
        "Statut (Payé/En attente)", "N° de Chèque", "Chèque Encaissé (Oui/Non)", "Date d'Encaissement",
        "Adhérent Lié", "Manifestation Liée", "Investissement Lié", "Équipement Partagé Lié",
        "N° Facture / Reçu", "Client Facture", "ID Transaction"
    ];

    const mapComptaRow = t => {
        const cat = (STATE.categories || []).find(c => c.id === t.categorie_id);
        const adh = (STATE.adherents || []).find(a => a.id === t.adherent_id);
        const man = (STATE.manifestations || []).find(m => m.id === t.manifestation_id);
        const inv = (STATE.investissements || []).find(i => i.id === t.investissement_id);
        const eq = (STATE.sharedEquipments || []).find(e => e.id === t.shared_equipment_id);
        const catNom = cat ? (cat.nom || cat.libelle || "") : (t.categorie_nom || "");
        const adhNom = adh ? `${adh.nom || ""} ${adh.prenom || ""}`.trim() : "";
        const manNom = man ? man.nom : (t.manifestation_nom || "");
        const invNom = inv ? inv.libelle : "";
        const eqNom = eq ? eq.nom : "";
        const exercice = getPeriodForDate(t.date_transaction) || t.exercice || "";

        return [
            t.date_transaction || "",
            exercice,
            catNom,
            t.description || "",
            toExcelNum(t.montant),
            Number(t.quantite || 1),
            toExcelNum(t.prix || t.prix_unitaire || t.montant),
            t.moyen_payement || "Chèque",
            t.moyen_payement_info || t.num_recu || "",
            t.paye ? "Payé" : "En attente",
            t.num_cheque || "",
            t.cheque_encaisse ? "Oui" : "Non",
            t.date_encaissement || "",
            adhNom,
            manNom,
            invNom,
            eqNom,
            t.facture_numero || t.num_recu || "",
            t.facture_client_nom || "",
            t.id || ""
        ];
    };

    let allTx = (STATE.transactions || []).slice();
    if (options.period) {
        allTx = allTx.filter(t => isDateInPeriod(t.date_transaction, options.period));
    }
    allTx.sort((a, b) => (b.date_transaction || "").localeCompare(a.date_transaction || ""));

    const depensesRows = allTx.filter(t => t.type_flux === "Dépense").map(mapComptaRow);
    const recettesRows = allTx.filter(t => t.type_flux === "Recette").map(mapComptaRow);

    appendSheetWithAutoCols(wb, [headersCompta, ...depensesRows], "Dépenses");
    appendSheetWithAutoCols(wb, [headersCompta, ...recettesRows], "Recettes");
    return { depensesCount: depensesRows.length, recettesCount: recettesRows.length };
}

/** Appends Manifestations & sub-ledger sheets, optionally scoped by manifestationId or period. */
function appendManifestationSheetsToWorkbook(wb, options = {}) {
    const selectedManifs = (STATE.manifestations || []).filter(m => {
        if (options.manifestationId) return m.id === options.manifestationId;
        if (options.period) return isDateInPeriod(m.date_debut, options.period);
        return true;
    });
    const allowedIds = (options.manifestationId || options.period)
        ? new Set(selectedManifs.map(m => m.id))
        : null;
    const isAllowed = (manifId) => !allowedIds || allowedIds.has(manifId);
    const getManifName = (manifId) => {
        const man = (STATE.manifestations || []).find(m => m.id === manifId);
        return man ? man.nom : (manifId === "man-fete-rurale" ? "Fête Rurale" : (manifId || ""));
    };

    const headersManifDep = [
        "Manifestation", "Date (AAAA-MM-JJ)", "Description / Objet", "Montant (€)",
        "Catégorie", "Bénéficiaire / Payé à", "Moyen de Paiement", "Détails / Infos Paiement", "Statut (Payé/En attente)",
        "Commentaire", "N° Transaction Compta Liée", "ID Dépense Manif"
    ];
    const manifExpenses = (STATE.feteRuraleExpenses || [])
        .filter(e => isAllowed(e.manifestation_id))
        .slice()
        .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const manifDepRows = manifExpenses.map(e => [
        getManifName(e.manifestation_id),
        e.date || "",
        e.description || "",
        toExcelNum(e.montant),
        e.categorie || "",
        e.paye_a || "",
        e.moyen_payement || "Espèces",
        e.moyen_payement_info || "",
        e.paye ? "Payé" : "En attente",
        e.commentaire || "",
        e.transaction_id || "",
        e.id || ""
    ]);
    appendSheetWithAutoCols(wb, [headersManifDep, ...manifDepRows], "Manif - Dépenses");

    const headersManifRec = [
        "Manifestation", "Stand", "Date (AAAA-MM-JJ)", "Montant Relevé (€)",
        "Moyen de Paiement", "Détails / Infos Paiement",
        "Commentaire / Détail", "N° Transaction Compta Liée", "ID Relève"
    ];
    const manifReceipts = (STATE.feteRuraleReceipts || [])
        .filter(r => isAllowed(r.manifestation_id))
        .slice()
        .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const manifRecRows = manifReceipts.map(r => {
        const stand = (STATE.feteRuraleStands || []).find(s => s.id === r.stand_id);
        return [
            getManifName(r.manifestation_id),
            stand ? stand.nom : (r.stand_id || ""),
            r.date || "",
            toExcelNum(r.montant),
            r.moyen_payement || "Espèces",
            r.moyen_payement_info || "",
            r.comment || "",
            r.transaction_id || "",
            r.id || ""
        ];
    });
    appendSheetWithAutoCols(wb, [headersManifRec, ...manifRecRows], "Manif - Recettes");

    const headersManifStands = [
        "Manifestation", "Nom du Stand", "Fond de Caisse Initial (€)", "ID Stand"
    ];
    const manifStandsRows = (STATE.feteRuraleStands || [])
        .filter(s => isAllowed(s.manifestation_id))
        .map(s => [
            getManifName(s.manifestation_id),
            s.nom || "",
            toExcelNum(s.fond_de_caisse),
            s.id || ""
        ]);
    appendSheetWithAutoCols(wb, [headersManifStands, ...manifStandsRows], "Manif - Stands");

    const headersManifPartners = [
        "Manifestation", "Entreprise / Partenaire", "Nom du Contact", "Suivi Par (Responsable)",
        "Montant Sponsoring (€)", "Moyen de Paiement", "Détails / Infos Paiement", "Statut (Payé/En attente)",
        "N° Transaction Compta Liée", "ID Partenaire"
    ];
    const manifPartnersRows = (STATE.feteRuralePartners || [])
        .filter(p => isAllowed(p.manifestation_id))
        .map(p => [
            getManifName(p.manifestation_id),
            p.entreprise || "",
            p.contact || "",
            p.suivi_par || "",
            toExcelNum(p.montant_sponsoring),
            p.moyen_payement || "Chèque",
            p.moyen_payement_info || "",
            p.paye ? "Payé" : "En attente",
            p.transaction_id || "",
            p.id || ""
        ]);
    appendSheetWithAutoCols(wb, [headersManifPartners, ...manifPartnersRows], "Manif - Sponsors");

    const headersMan = [
        "Nom de l'Événement", "Date Début (AAAA-MM-JJ)", "Date Fin (AAAA-MM-JJ)", "Lieu",
        "Budget Prévu (€)", "Statut (En cours/Terminée)", "Total Recettes Réalisées (€)",
        "Total Dépenses Réalisées (€)", "Résultat Net (€)", "Description / Détails",
        "Événement Spécial", "ID Manifestation"
    ];
    const manRows = selectedManifs.map(m => {
        const finances = typeof getManifestationFinances === 'function'
            ? getManifestationFinances(m.id)
            : { recettes: 0, depenses: 0, bilan: 0 };
        return [
            m.nom || "",
            m.date_debut || "",
            m.date_fin || "",
            m.lieu || "",
            toExcelNum(m.budget_prevu),
            m.statut || "Terminée",
            toExcelNum(finances.recettes),
            toExcelNum(finances.depenses),
            toExcelNum(finances.bilan),
            m.description || "",
            m.special ? "Oui" : "Non",
            m.id || ""
        ];
    });
    appendSheetWithAutoCols(wb, [headersMan, ...manRows], "Manifestations");
    return { manifsCount: manRows.length };
}

function appendAdherentsSheetToWorkbook(wb) {
    const headersAdh = [
        "N° Adhérent", "Nom", "Prénom", "Sexe", "Date Naissance (AAAA-MM-JJ)",
        "Email", "Téléphone", "Adresse", "Section", "Date Adhésion (AAAA-MM-JJ)",
        "Cotisation Réglée (Oui/Non)", "Cotisation à Jour (Oui/Non)", "Périodes Gestanet", "ID Adhérent"
    ];
    const adhRows = (STATE.adherents || []).map(a => [
        a.numero_adherent || "",
        a.nom || "",
        a.prenom || "",
        a.sexe || "",
        a.date_naissance || "",
        a.email || "",
        a.telephone || "",
        a.adresse || "",
        a.section || "Général",
        a.date_adhesion || "",
        a.cotisation_reglee ? "Oui" : "Non",
        a.cotisation_a_jour ? "Oui" : "Non",
        Array.isArray(a.gestanet_periods) ? a.gestanet_periods.join(", ") : (a.gestanet_periods || ""),
        a.id || ""
    ]);
    appendSheetWithAutoCols(wb, [headersAdh, ...adhRows], "Adhérents");
    return adhRows.length;
}

function appendInvestissementsSheetToWorkbook(wb) {
    const headersInv = [
        "Libellé Matériel", "Date Acquisition (AAAA-MM-JJ)", "Montant Achat (€)",
        "Durée Amortissement (ans)", "Amortissement Annuel (€/an)", "Valeur Résiduelle (€)",
        "État (Neuf/Occasion)", "Moyen de Paiement", "N° de Chèque", "Chèque Encaissé (Oui/Non)",
        "Remarques", "ID Investissement"
    ];
    const invRows = (STATE.investissements || []).map(i => {
        const duree = Number(i.duree_amortissement_ans || 0);
        const montant = Number(i.montant_achat || 0);
        const amortAnnuel = duree > 0 ? toExcelNum(montant / duree) : 0;
        return [
            i.libelle || "",
            i.date_acquisition || "",
            toExcelNum(montant),
            duree,
            amortAnnuel,
            toExcelNum(i.valeur_residuelle),
            i.etat || "Neuf",
            i.moyen_payement || "Virement",
            i.num_cheque || "",
            i.cheque_encaisse ? "Oui" : "Non",
            i.remarques || "",
            i.id || ""
        ];
    });
    appendSheetWithAutoCols(wb, [headersInv, ...invRows], "Investissements");
    return invRows.length;
}

function appendStockSheetToWorkbook(wb) {
    const headersStock = [
        "Nom Article / Boisson", "Catégorie de Stock", "Prix Vente Unitaire (€)",
        "Quantité en Stock", "Unité", "Contenance", "Seuil d'Alerte",
        "Valeur Stock Estimée (€)", "Statut Alerte", "ID Produit"
    ];
    const stockRows = (STATE.produits || []).map(p => {
        const qte = Number(p.quantite_stock || 0);
        const prix = Number(p.prix || 0);
        const seuil = Number(p.seuil_alerte || 0);
        const alerte = qte <= seuil ? "Alerte Stock Bas" : "OK";
        return [
            p.nom_boisson || "",
            p.categorie_stock || "Boissons",
            toExcelNum(prix),
            qte,
            p.unite || "bouteille",
            p.contenance || "",
            seuil,
            toExcelNum(qte * prix),
            alerte,
            p.id || ""
        ];
    });
    appendSheetWithAutoCols(wb, [headersStock, ...stockRows], "Stock & Buvette");
    return stockRows.length;
}

function appendTennisSheetToWorkbook(wb) {
    const headersTennis = [
        "Date (AAAA-MM-JJ)", "Créneau Horaire", "Court", "Adhérent (Nom Prénom)",
        "Email Adhérent", "Téléphone Adhérent", "ID Réservation"
    ];
    const tennisRows = (STATE.reservations || []).map(r => {
        const adh = (STATE.adherents || []).find(a => a.id === r.adherent_id);
        const adhNom = adh ? `${adh.nom || ""} ${adh.prenom || ""}`.trim() : (r.adherent_id || "");
        const hourStr = (r.hour !== undefined && r.hour !== null) ? `${r.hour}h00 - ${Number(r.hour) + 1}h00` : "";
        return [
            r.date || "",
            hourStr,
            r.court || "Court 1",
            adhNom,
            adh ? (adh.email || "") : "",
            adh ? (adh.telephone || "") : "",
            r.id || ""
        ];
    });
    appendSheetWithAutoCols(wb, [headersTennis, ...tennisRows], "Réservations Tennis");
    return tennisRows.length;
}

/** Appends Salle des Fêtes sheet using an explicit list or all reservations. */
function appendSalleSheetToWorkbook(wb, options = {}) {
    const headersSalle = [
        "Date Début (AAAA-MM-JJ)", "Date Fin (AAAA-MM-JJ)", "Heure Début", "Heure Fin",
        "Événement / Objet", "Locataire / Responsable", "Téléphone", "Email",
        "Type", "Statut", "Couleur", "Tarif Location (€)", "Chauffage Mairie (€)", "Total Locataire (€)", "Caution (€)",
        "Moyen Paiement", "Réglée", "ID Transaction Recette", "Commentaire", "ID"
    ];
    const sourceList = Array.isArray(options.reservations) ? options.reservations : (STATE.salleReservations || []);
    const salleRows = [...sourceList]
        .sort((a, b) => (a.date_debut || "").localeCompare(b.date_debut || ""))
        .map(r => {
            const locVal = toExcelNum(r.tarif);
            const chaufVal = toExcelNum(getReservationChauffageAmount(r));
            return [
                r.date_debut || "",
                r.date_fin || r.date_debut || "",
                r.heure_debut || "",
                r.heure_fin || "",
                r.titre || "",
                r.locataire || "",
                r.telephone || "",
                r.email || "",
                getSalleTypeDisplayLabel(r.type_reservation),
                r.statut || "Confirmée",
                getSalleColorForType(r.type_reservation),
                locVal,
                chaufVal,
                toExcelNum(locVal + chaufVal),
                toExcelNum(r.caution),
                r.moyen_payement || "",
                r.paye ? "Oui" : "Non",
                r.transaction_id || "",
                r.commentaire || "",
                r.id || ""
            ];
        });
    appendSheetWithAutoCols(wb, [headersSalle, ...salleRows], "Salle des Fêtes");
    return salleRows.length;
}

/** Appends Bilan Financier summary, category breakdowns, and heating follow-up sheets for a period. */
function appendBilanSheetsToWorkbook(wb, period = STATE.currentPeriod) {
    const data = computeBilanAnnuelData(period);
    const periodLabel = period || "Toutes périodes";

    const syntheseRows = [
        ["Indicateur", "Montant (€)", "Exercice"],
        ["Total Recettes (Compta)", toExcelNum(data.recTotal), periodLabel],
        ["Total Dépenses (Compta)", toExcelNum(data.depTotal), periodLabel],
        ["Résultat Net Manifestations", toExcelNum(data.totalManifNet), periodLabel],
        ["Solde Équipements Partagés", toExcelNum(data.totalEquipNet), periodLabel],
        ["Bilan Net Global", toExcelNum(data.net), periodLabel],
        ["", "", ""],
        ["Suivi Chauffage Salle des Fêtes (Reversement Mairie)", "", ""],
        ["Total Recettes Salle encaissé", toExcelNum(data.salleBrutRecettes), periodLabel],
        ["Total Chauffage relevé", toExcelNum(data.salleChauffageEncaisse), periodLabel],
        ["Part Location (hors chauffage)", toExcelNum(data.salleNetRecettes), periodLabel],
        ["Dépenses « Chauffage Salle des Fêtes »", toExcelNum(data.chauffageDejaReverse), periodLabel],
        ["Chauffage en attente d'encaissement", toExcelNum(data.chauffageEnAttente), periodLabel],
        ["Reste à reverser Mairie", toExcelNum(data.resteAReverserMairie), periodLabel]
    ];
    appendSheetWithAutoCols(wb, syntheseRows, "Synthèse Bilan");

    const recCatRows = [["Catégorie Recette", "Montant (€)"]];
    Object.keys(data.catRecTotals).forEach(name => {
        recCatRows.push([name, toExcelNum(data.catRecTotals[name])]);
    });
    appendSheetWithAutoCols(wb, recCatRows, "Recettes par Catégorie");

    const depCatRows = [["Catégorie Dépense", "Montant (€)"]];
    Object.keys(data.catDepTotals).forEach(name => {
        depCatRows.push([name, toExcelNum(data.catDepTotals[name])]);
    });
    appendSheetWithAutoCols(wb, depCatRows, "Dépenses par Catégorie");

    const manifRows = [["Manifestation", "Date (AAAA-MM-JJ)", "Recettes (€)", "Dépenses (€)", "Bilan Net (€)"]];
    Object.keys(data.manifTotals).forEach(id => {
        const m = data.manifTotals[id];
        manifRows.push([
            m.nom || "",
            m.date || "",
            toExcelNum(m.recettes),
            toExcelNum(m.depenses),
            toExcelNum(m.recettes - m.depenses)
        ]);
    });
    appendSheetWithAutoCols(wb, manifRows, "Bilan Manifestations");

    const chaufRows = [["Date (AAAA-MM-JJ)", "Événement / Réservation", "Locataire", "Location (€)", "Chauffage (€)", "Total (€)", "Statut"]];
    data.salleChauffageReservations.forEach(r => {
        const locAmt = toExcelNum(r.tarif);
        const chaufAmt = toExcelNum(getReservationChauffageAmount(r));
        const linkedTx = r.transaction_id ? (STATE.transactions || []).find(t => t.id === r.transaction_id) : null;
        const isPaid = linkedTx ? !!linkedTx.paye : !!r.paye;
        chaufRows.push([
            r.date_debut || "",
            r.titre || "Réservation",
            r.locataire || "",
            locAmt,
            chaufAmt,
            toExcelNum(locAmt + chaufAmt),
            isPaid ? "Réglé" : "En attente"
        ]);
    });
    appendSheetWithAutoCols(wb, chaufRows, "Suivi Chauffage Salle");
    return data;
}

function appendEquipmentsSheetToWorkbook(wb) {
    const headersEquip = [
        "Nom du Matériel", "Description", "Associations Partenaires Associées", "ID Équipement"
    ];
    const equipRows = (STATE.sharedEquipments || []).map(e => [
        e.nom || "",
        e.description || "",
        Array.isArray(e.partners) ? e.partners.join(", ") : (e.partners || ""),
        e.id || ""
    ]);
    appendSheetWithAutoCols(wb, [headersEquip, ...equipRows], "Équipements Partagés");
    return equipRows.length;
}

function appendAssocSheetToWorkbook(wb) {
    const headersAssoc = [
        "Nom de l'Association", "Personne Contact", "Email", "Téléphone",
        "Adresse", "N° SIRET", "ID Association"
    ];
    const assocRows = (STATE.partnerAssociations || []).map(pa => [
        pa.nom || "",
        pa.contact || "",
        pa.email || "",
        pa.phone || "",
        pa.adresse || "",
        pa.siret || "",
        pa.id || ""
    ]);
    appendSheetWithAutoCols(wb, [headersAssoc, ...assocRows], "Assoc Partenaires");
    return assocRows.length;
}

function appendNotesSheetToWorkbook(wb) {
    const headersNotes = [
        "Titre de la Note / Réunion", "Date (AAAA-MM-JJ)", "Manifestation Liée",
        "Contenu / Compte-Rendu", "ID Note"
    ];
    const notesRows = (STATE.notes || []).map(n => {
        const man = (STATE.manifestations || []).find(m => m.id === n.manifestation_id);
        return [
            n.titre || "",
            n.date_reunion || "",
            man ? man.nom : "",
            n.contenu || "",
            n.id || ""
        ];
    });
    appendSheetWithAutoCols(wb, [headersNotes, ...notesRows], "Notes & Réunions");
    return notesRows.length;
}

function appendCategoriesSheetToWorkbook(wb) {
    const headersCat = [
        "Libellé de la Catégorie", "Type de Flux (Recette/Dépense)", "ID Catégorie"
    ];
    const catRows = (STATE.categories || []).map(c => [
        c.nom || c.libelle || "",
        c.type || "Recette",
        c.id || ""
    ]);
    appendSheetWithAutoCols(wb, [headersCat, ...catRows], "Catégories Compta");
    return catRows.length;
}

function appendUsersSheetToWorkbook(wb) {
    const headersUsers = [
        "Nom Utilisateur", "Email", "Rôle", "Permissions Spécifiques", "Date Création", "ID Profil"
    ];
    const userRows = (STATE.profiles || []).map(p => [
        p.name || "",
        p.email || "",
        p.role || "Utilisateur",
        p.permissions ? JSON.stringify(p.permissions) : "Toutes les autorisations",
        p.created_at || "",
        p.id || ""
    ]);
    appendSheetWithAutoCols(wb, [headersUsers, ...userRows], "Utilisateurs & Droits");
    return userRows.length;
}

function appendIdeasSheetToWorkbook(wb) {
    const headersIdeas = [
        "Description de la Demande / Idée", "Type (Amélioration/Bug/Idée)", "Statut (À faire/En cours/Fait)", "Date Création", "ID"
    ];
    const ideaRows = (STATE.evolutionNotes || []).map(en => [
        en.text || "",
        en.type || "Idée",
        en.status || "À faire",
        en.created_at || "",
        en.id || ""
    ]);
    appendSheetWithAutoCols(wb, [headersIdeas, ...ideaRows], "Boîte à Idées");
    return ideaRows.length;
}

function appendParamsSheetToWorkbook(wb) {
    const headersParams = [
        "Catégorie de Paramètre", "Paramètre / Clé", "Valeur Actuelle", "Description & Usage"
    ];
    const emitter = typeof getEmitterInfo === 'function' ? getEmitterInfo() : {};
    const cotisAmount = typeof getCotisationAmount === 'function' ? getCotisationAmount() : 20.00;
    const logoUrl = localStorage.getItem("foyer_logo_url") || "logo.png";
    const logoOpacity = localStorage.getItem("foyer_logo_opacity") !== null ? Number(localStorage.getItem("foyer_logo_opacity")) : 0.05;

    const paramsRows = [
        ["Association", "Nom de l'Association", emitter.nom || "", "Nom officiel de l'association (émetteur des factures et reçus)"],
        ["Association", "Statut Juridique", emitter.status || "", "Forme juridique (ex: Association Loi 1901)"],
        ["Association", "Adresse du Siège", emitter.adresse || "", "Adresse postale officielle de l'association"],
        ["Association", "Email de Contact", emitter.email || "", "Adresse électronique officielle de contact"],
        ["Association", "Téléphone", emitter.phone || "", "Numéro de téléphone de contact"],
        ["Association", "Numéro SIRET", emitter.siret || "", "Numéro SIRET officiel de l'association"],
        ["Association", "Coordonnées Bancaires (IBAN)", emitter.iban || "", "Numéro IBAN bancaire figurant sur les factures et reçus"],
        ["Adhésions", "Tarif Cotisation Annuelle Standard (€)", toExcelNum(cotisAmount), "Montant par défaut de la cotisation annuelle adhérent"],
        ["Personnalisation", "Opacité du Filigrane Logo", `${Math.round(logoOpacity * 100)}%`, "Niveau de transparence du filigrane d'arrière-plan"],
        ["Personnalisation", "Source Logo", logoUrl.startsWith("data:") ? "Image personnalisée en cache" : logoUrl, "Chemin ou source du logo actif"],
        ["Système & Cloud", "Mode de Base de Données", (dbMode || "local").toUpperCase(), "Moteur actif : LOCAL (navigateur), SUPABASE ou FIREBASE"],
        ["Système & Cloud", "Supabase Cloud URL", STATE.supabaseConfig?.url || "Non configuré", "URL de l'instance PostgreSQL Supabase Cloud"],
        ["Système & Cloud", "Supabase Project Ref", STATE.supabaseConfig?.projectRef || "", "Référence unique du projet Supabase"],
        ["Système & Cloud", "Supabase Synchro en Temps Réel", STATE.supabaseEnabled ? "Activé" : "Désactivé", "État de la synchronisation Supabase en temps réel"],
        ["Système & Cloud", "Période Comptable Active", STATE.currentPeriod || "Toutes", "Exercice comptable actuellement sélectionné"],
        ["Système & Cloud", "Version du Logiciel", APP_VERSION, "Numéro de version de l'application Foyer Rural"],
        ["Exportation", "Date et Heure de l'Export", new Date().toLocaleString("fr-FR"), "Horodatage précis de la génération de ce classeur Excel"]
    ];
    appendSheetWithAutoCols(wb, [headersParams, ...paramsRows], "Paramètres");
    return paramsRows.length;
}

/** Full multi-sheet workbook export — reserved exclusively for Paramètres. */
function exportFullDatabaseToExcel() {
    if (typeof XLSX === 'undefined') {
        alert("La bibliothèque Excel (SheetJS) n'est pas encore chargée. Veuillez patienter ou vérifier votre connexion.");
        return;
    }

    const wb = XLSX.utils.book_new();
    appendComptaSheetsToWorkbook(wb);
    appendManifestationSheetsToWorkbook(wb);
    appendAdherentsSheetToWorkbook(wb);
    appendInvestissementsSheetToWorkbook(wb);
    appendStockSheetToWorkbook(wb);
    appendTennisSheetToWorkbook(wb);
    appendSalleSheetToWorkbook(wb);
    if (typeof appendFacturesSheetToWorkbook === "function") {
        appendFacturesSheetToWorkbook(wb);
    }
    appendEquipmentsSheetToWorkbook(wb);
    appendAssocSheetToWorkbook(wb);
    appendNotesSheetToWorkbook(wb);
    appendCategoriesSheetToWorkbook(wb);
    appendUsersSheetToWorkbook(wb);
    appendIdeasSheetToWorkbook(wb);
    appendParamsSheetToWorkbook(wb);

    const todayStr = new Date().toISOString().split('T')[0];
    const filename = `Donnees_Completes_Foyer_Rural_${todayStr}.xlsx`;
    XLSX.writeFile(wb, filename);

    alert(`✅ Exportation Excel terminée avec succès !\n\nLe classeur complet comprend 18 onglets avec l'intégralité absolue de vos données :\n• Dépenses & Recettes (Comptabilité Générale, toutes périodes confondues)\n• Manifestations (Dépenses analytiques, Relèves des stands, Fonds de caisse, Sponsors et Bilans synthétiques)\n• Adhérents, Investissements, Stock & Buvette\n• Réservations Tennis, Matériel Partagé, Associations Partenaires\n• Notes & Réunions, Catégories Compta, Utilisateurs & Droits\n• Boîte à Idées et Paramètres & Configuration Générale.`);
}

/** Returns the active sidebar tab ID (e.g. 'salle', 'comptabilite', 'bilan', 'manifestations'). */
function getActiveTabId() {
    const activeNav = document.querySelector(".nav-item.active");
    if (activeNav) {
        const dt = activeNav.getAttribute("data-tab");
        if (dt) return dt;
    }
    const activePane = document.querySelector(".tab-pane.active");
    if (activePane && activePane.id && activePane.id.startsWith("tab-")) {
        return activePane.id.slice(4);
    }
    return "dashboard";
}

/** Exports exclusively the data displayed by the currently selected tab. */
function exportCurrentTabToExcel(explicitTabId = null) {
    if (typeof XLSX === 'undefined') {
        alert("La bibliothèque Excel (SheetJS) n'est pas encore chargée. Veuillez patienter ou vérifier votre connexion.");
        return;
    }

    const tabId = explicitTabId || getActiveTabId();
    if (tabId === "settings") {
        exportFullDatabaseToExcel();
        return;
    }

    const wb = XLSX.utils.book_new();
    const todayStr = new Date().toISOString().split('T')[0];
    const toSlug = (val) => String(val || "Toutes").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "Export";
    const periodSlug = toSlug(STATE.currentPeriod || "Toutes");

    let filename = `Export_${toSlug(tabId)}_${todayStr}.xlsx`;
    let summary = "";

    const TAB_EXPORTERS = {
        salle: () => {
            const year = salleActiveYear;
            const yearStart = `${year}-01-01`;
            const yearEnd = `${year}-12-31`;
            const filtered = getFilteredSalleReservations().filter(r => {
                if (!r.date_debut) return false;
                const dEnd = r.date_fin || r.date_debut;
                return r.date_debut <= yearEnd && dEnd >= yearStart;
            });
            const count = appendSalleSheetToWorkbook(wb, { reservations: filtered });
            filename = `Salle_des_Fetes_${year}_${todayStr}.xlsx`;
            summary = `Onglet Salle des Fêtes (${year}) : ${count} réservation(s) exportée(s).`;
        },
        comptabilite: () => {
            const period = STATE.currentPeriod || "";
            const { depensesCount, recettesCount } = appendComptaSheetsToWorkbook(wb, { period });
            filename = `Comptabilite_${periodSlug}_${todayStr}.xlsx`;
            summary = `Onglet Comptabilité (${period || "Toutes périodes"}) : ${depensesCount} dépense(s) et ${recettesCount} recette(s) exportées.`;
        },
        factures: () => {
            const count = typeof appendFacturesSheetToWorkbook === "function" ? appendFacturesSheetToWorkbook(wb) : 0;
            filename = `Factures_${todayStr}.xlsx`;
            summary = `Onglet Factures : ${count} facture(s) exportée(s).`;
        },
        bilan: () => {
            const period = STATE.currentPeriod || "";
            appendBilanSheetsToWorkbook(wb, period);
            filename = `Bilan_Financier_${periodSlug}_${todayStr}.xlsx`;
            summary = `Onglet Bilan Financier (${period || "Toutes périodes"}) exporté.`;
        },
        manifestations: () => {
            const period = STATE.currentPeriod || "";
            const detailsPanel = document.getElementById("manifestation-details-panel");
            const isDetailOpen = !!(detailsPanel && detailsPanel.style && detailsPanel.style.display !== "none" && activeManifestationId);
            if (isDetailOpen) {
                const man = (STATE.manifestations || []).find(m => m.id === activeManifestationId);
                appendManifestationSheetsToWorkbook(wb, { manifestationId: activeManifestationId });
                filename = `Manifestation_${toSlug(man ? man.nom : activeManifestationId)}_${todayStr}.xlsx`;
                summary = `Manifestation « ${man ? man.nom : activeManifestationId} » exportée.`;
            } else {
                const { manifsCount } = appendManifestationSheetsToWorkbook(wb, { period });
                filename = `Manifestations_${periodSlug}_${todayStr}.xlsx`;
                summary = `Onglet Manifestations (${period || "Toutes périodes"}) : ${manifsCount} événement(s) exporté(s).`;
            }
        },
        adherents: () => {
            const count = appendAdherentsSheetToWorkbook(wb);
            filename = `Adherents_${todayStr}.xlsx`;
            summary = `Onglet Adhérents : ${count} membre(s) exporté(s).`;
        },
        tennis: () => {
            const count = appendTennisSheetToWorkbook(wb);
            filename = `Reservations_Tennis_${todayStr}.xlsx`;
            summary = `Onglet Réservation Tennis : ${count} créneau(x) exporté(s).`;
        },
        reserve: () => {
            const count = appendStockSheetToWorkbook(wb);
            filename = `Stock_Buvette_${todayStr}.xlsx`;
            summary = `Onglet Boissons & Réserve : ${count} produit(s) exporté(s).`;
        },
        investissements: () => {
            const count = appendInvestissementsSheetToWorkbook(wb);
            filename = `Investissements_${todayStr}.xlsx`;
            summary = `Onglet Investissements : ${count} matériel(s) exporté(s).`;
        },
        notes: () => {
            const count = appendNotesSheetToWorkbook(wb);
            filename = `Notes_Reunions_${todayStr}.xlsx`;
            summary = `Onglet Réunions & Notes : ${count} note(s) exportée(s).`;
        }
    };

    const handler = TAB_EXPORTERS[tabId];
    if (!handler) {
        alert("Utilisez le bouton d'export dans Paramètres pour exporter l'intégralité de la base.");
        return;
    }

    handler();
    XLSX.writeFile(wb, filename);
    alert(`✅ Exportation Excel terminée (${filename})\n\n${summary}`);
}

// Drag & Drop handlers for Excel Drop Zone
function handleExcelDragOver(e) {
    e.preventDefault();
    e.stopPropagation();
    const zone = document.getElementById("excel-drop-zone");
    if (zone) {
        zone.style.borderColor = "var(--secondary)";
        zone.style.background = "rgba(16, 185, 129, 0.08)";
    }
}

function handleExcelDragLeave(e) {
    e.preventDefault();
    e.stopPropagation();
    const zone = document.getElementById("excel-drop-zone");
    if (zone) {
        zone.style.borderColor = "var(--primary)";
        zone.style.background = "rgba(99, 102, 241, 0.04)";
    }
}

function handleExcelDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    const zone = document.getElementById("excel-drop-zone");
    if (zone) {
        zone.style.borderColor = "var(--primary)";
        zone.style.background = "rgba(99, 102, 241, 0.04)";
    }
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
        parseAndImportExcelFile(files[0]);
    }
}

function importExcelDatabase(e) {
    const file = e.target.files[0];
    if (file) {
        parseAndImportExcelFile(file);
    }
}

function parseExcelDateValue(val) {
    if (!val) return new Date().toISOString().split('T')[0];
    if (typeof val === 'number') {
        if (typeof XLSX !== 'undefined' && XLSX.SSF) {
            const dateObj = XLSX.SSF.parse_date_code(val);
            if (dateObj) {
                const y = dateObj.y;
                const m = String(dateObj.m).padStart(2, '0');
                const d = String(dateObj.d).padStart(2, '0');
                return `${y}-${m}-${d}`;
            }
        }
    }
    const str = String(val).trim();
    if (str.includes('/')) {
        const parts = str.split('/');
        if (parts.length === 3) {
            const d = parts[0].padStart(2, '0');
            const m = parts[1].padStart(2, '0');
            const y = parts[2].length === 2 ? '20' + parts[2] : parts[2];
            return `${y}-${m}-${d}`;
        }
    }
    if (str.match(/^\d{4}-\d{2}-\d{2}/)) {
        return str.substring(0, 10);
    }
    return str;
}

function parseExcelBoolValue(val) {
    if (typeof val === 'boolean') return val;
    if (!val) return false;
    const s = String(val).trim().toLowerCase();
    return s === 'oui' || s === 'true' || s === '1' || s === 'vrai';
}

function parseExcelNumValue(val) {
    if (typeof val === 'number') return val;
    if (!val) return 0;
    const cleaned = String(val).replace(',', '.').replace(/[^0-9.-]/g, '');
    return parseFloat(cleaned) || 0;
}

function findColIndex(headersRow, keywords, defaultIndex) {
    if (!headersRow || !Array.isArray(headersRow)) return defaultIndex;
    for (let i = 0; i < headersRow.length; i++) {
        const h = String(headersRow[i] || "").toLowerCase().trim();
        for (const kw of keywords) {
            if (h.includes(kw)) return i;
        }
    }
    return defaultIndex;
}

function parseAndImportExcelFile(file) {
    if (typeof XLSX === 'undefined') {
        alert("La bibliothèque Excel (SheetJS) n'est pas disponible.");
        return;
    }

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array', cellDates: true });

            let countTx = 0, countSkippedTx = 0, countAdh = 0, countMan = 0, countInv = 0, countManTx = 0, countProd = 0;

            workbook.SheetNames.forEach((sheetName, sheetIndex) => {
                const sheet = workbook.Sheets[sheetName];
                const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });

                if (!rows || rows.length <= 1) return;

                const nameLower = String(sheetName || "").toLowerCase();
                const headers = rows[0] || [];

                // Helper to get category name safely
                const getCatName = c => String(c ? (c.nom || c.libelle || "") : "").toLowerCase().trim();

                const isManifSubSheet = nameLower.includes("manif") || nameLower.includes("fête") || nameLower.includes("fete");

                // --- A. Manifestation Sub-sheets ---
                if (isManifSubSheet && (nameLower.includes("dépense") || nameLower.includes("depense"))) {
                    // 1. Manifestation Expenses
                    const manIdx = findColIndex(headers, ["manifestation", "événement", "evenement"], 0);
                    const dateIdx = findColIndex(headers, ["date"], 1);
                    const descIdx = findColIndex(headers, ["description", "objet", "libellé", "libelle"], 2);
                    const montIdx = findColIndex(headers, ["montant", "total", "prix"], 3);
                    const catIdx = findColIndex(headers, ["catégorie", "categorie"], 4);
                    const payeAIdx = findColIndex(headers, ["bénéficiaire", "payé", "fournisseur"], 5);
                    const moyenIdx = findColIndex(headers, ["moyen", "paiement", "mode"], 6);
                    const moyenInfoIdx = findColIndex(headers, ["détails / infos paiement", "infos paiement", "détail paiement", "info paiement"], -1);
                    const statusIdx = findColIndex(headers, ["statut", "état", "etat"], 7);
                    const commIdx = findColIndex(headers, ["commentaire", "détail", "detail"], 8);
                    const txIdIdx = findColIndex(headers, ["transaction", "liée", "compta"], 9);

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;
                        const manName = String(r[manIdx] || "").trim();
                        const dateRaw = r[dateIdx];
                        const desc = String(r[descIdx] || "").trim();
                        const mont = parseExcelNumValue(r[montIdx]);
                        if (!dateRaw && !desc && mont === 0) continue;

                        const dateStr = parseExcelDateValue(dateRaw);
                        let manId = "man-fete-rurale";
                        if (manName) {
                            const foundMan = (STATE.manifestations || []).find(m => (m.nom || "").toLowerCase() === manName.toLowerCase());
                            if (foundMan) manId = foundMan.id;
                        }

                        const isDup = (STATE.feteRuraleExpenses || []).some(exp => 
                            exp.manifestation_id === manId && exp.date === dateStr && Math.abs(Number(exp.montant) - mont) < 0.01 && (exp.description || "").trim().toLowerCase() === desc.toLowerCase()
                        );
                        if (!isDup) {
                            const moyenInfo = moyenInfoIdx !== -1 ? String(r[moyenInfoIdx] || "").trim() : "";
                            const rawComm = String(r[commIdx] || "").trim();
                            const packedComm = packCommentWithPaymentInfo(rawComm, moyenInfo);
                            const newExp = {
                                id: "exp-" + Date.now() + Math.random().toString(36).substr(2, 4),
                                manifestation_id: manId,
                                date: dateStr,
                                description: desc,
                                montant: mont,
                                categorie: String(r[catIdx] || "").trim(),
                                paye_a: String(r[payeAIdx] || "").trim(),
                                moyen_payement: String(r[moyenIdx] || "Espèces").trim(),
                                moyen_payement_info: moyenInfo,
                                paye: !String(r[statusIdx] || "Payé").toLowerCase().includes("attente"),
                                commentaire: packedComm,
                                transaction_id: txIdIdx !== -1 ? String(r[txIdIdx] || "").trim() : ""
                            };
                            STATE.feteRuraleExpenses.push(newExp);
                            if (isCloudDb()) {
                                db.collection("fete_rurale_expenses").doc(newExp.id).set(newExp).catch(err => console.error(err));
                            }
                            countManTx++;
                        }
                    }
                }
                else if (isManifSubSheet && (nameLower.includes("recette") || nameLower.includes("relève") || nameLower.includes("releve"))) {
                    // 2. Manifestation Receipts
                    const manIdx = findColIndex(headers, ["manifestation"], 0);
                    const standIdx = findColIndex(headers, ["stand", "poste", "caisse"], 1);
                    const dateIdx = findColIndex(headers, ["date"], 2);
                    const montIdx = findColIndex(headers, ["montant", "recette", "total"], 3);
                    const moyenIdx = findColIndex(headers, ["moyen", "paiement"], -1);
                    const moyenInfoIdx = findColIndex(headers, ["détails / infos paiement", "infos paiement", "détail paiement", "info paiement"], -1);
                    const commIdx = findColIndex(headers, ["commentaire", "détail", "detail", "comment"], 4);
                    const txIdIdx = findColIndex(headers, ["transaction", "liée", "compta"], 5);

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;
                        const manName = String(r[manIdx] || "").trim();
                        const standName = String(r[standIdx] || "").trim();
                        const dateRaw = r[dateIdx];
                        const mont = parseExcelNumValue(r[montIdx]);
                        if (!dateRaw && mont === 0) continue;

                        const dateStr = parseExcelDateValue(dateRaw);
                        let manId = "man-fete-rurale";
                        if (manName) {
                            const foundMan = (STATE.manifestations || []).find(m => (m.nom || "").toLowerCase() === manName.toLowerCase());
                            if (foundMan) manId = foundMan.id;
                        }

                        let standId = "";
                        if (standName) {
                            let foundStand = (STATE.feteRuraleStands || []).find(s => (s.nom || "").toLowerCase() === standName.toLowerCase() && s.manifestation_id === manId);
                            if (!foundStand) {
                                foundStand = {
                                    id: "std-" + Date.now() + Math.random().toString(36).substr(2, 4),
                                    nom: standName,
                                    fond_de_caisse: 0,
                                    manifestation_id: manId
                                };
                                STATE.feteRuraleStands.push(foundStand);
                                if (isCloudDb()) {
                                    db.collection("fete_rurale_stands").doc(foundStand.id).set(foundStand).catch(err => console.error(err));
                                }
                            }
                            standId = foundStand.id;
                        }

                        const isDup = (STATE.feteRuraleReceipts || []).some(rc => 
                            rc.manifestation_id === manId && rc.stand_id === standId && rc.date === dateStr && Math.abs(Number(rc.montant) - mont) < 0.01
                        );
                        if (!isDup) {
                            const rMoyen = moyenIdx !== -1 ? String(r[moyenIdx] || "Espèces").trim() : "Espèces";
                            const rMoyenInfo = moyenInfoIdx !== -1 ? String(r[moyenInfoIdx] || "").trim() : "";
                            const rawComm = String(r[commIdx] || "").trim();
                            const packedComm = packReceiptComment(rawComm, rMoyen, rMoyenInfo);
                            const newRec = {
                                id: "rec-" + Date.now() + Math.random().toString(36).substr(2, 4),
                                manifestation_id: manId,
                                stand_id: standId,
                                date: dateStr,
                                montant: mont,
                                comment: packedComm,
                                moyen_payement: rMoyen,
                                moyen_payement_info: rMoyenInfo,
                                transaction_id: txIdIdx !== -1 ? String(r[txIdIdx] || "").trim() : ""
                            };
                            STATE.feteRuraleReceipts.push(newRec);
                            if (isCloudDb()) {
                                db.collection("fete_rurale_receipts").doc(newRec.id).set(newRec).catch(err => console.error(err));
                            }
                            countManTx++;
                        }
                    }
                }
                else if (isManifSubSheet && nameLower.includes("stand")) {
                    // 3. Manifestation Stands
                    const manIdx = findColIndex(headers, ["manifestation"], 0);
                    const nomIdx = findColIndex(headers, ["stand", "nom"], 1);
                    const fondIdx = findColIndex(headers, ["fond", "caisse"], 2);

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;
                        const nom = String(r[nomIdx] || "").trim();
                        if (!nom) continue;
                        const manName = String(r[manIdx] || "").trim();
                        let manId = "man-fete-rurale";
                        if (manName) {
                            const foundMan = (STATE.manifestations || []).find(m => (m.nom || "").toLowerCase() === manName.toLowerCase());
                            if (foundMan) manId = foundMan.id;
                        }
                        const fond = parseExcelNumValue(r[fondIdx]);

                        const existing = (STATE.feteRuraleStands || []).find(s => (s.nom || "").toLowerCase() === nom.toLowerCase() && s.manifestation_id === manId);
                        if (existing) {
                            if (fond > 0) existing.fond_de_caisse = fond;
                            if (isCloudDb()) {
                                db.collection("fete_rurale_stands").doc(existing.id).set(existing).catch(err => console.error(err));
                            }
                        } else {
                            const newStd = {
                                id: "std-" + Date.now() + Math.random().toString(36).substr(2, 4),
                                nom,
                                fond_de_caisse: fond,
                                manifestation_id: manId
                            };
                            STATE.feteRuraleStands.push(newStd);
                            if (isCloudDb()) {
                                db.collection("fete_rurale_stands").doc(newStd.id).set(newStd).catch(err => console.error(err));
                            }
                        }
                        countManTx++;
                    }
                }
                else if (isManifSubSheet && (nameLower.includes("sponsor") || nameLower.includes("partenaire"))) {
                    // 4. Manifestation Sponsors
                    const manIdx = findColIndex(headers, ["manifestation"], 0);
                    const entIdx = findColIndex(headers, ["entreprise", "partenaire", "nom"], 1);
                    const contIdx = findColIndex(headers, ["contact"], 2);
                    const suiviIdx = findColIndex(headers, ["suivi", "responsable"], 3);
                    const montIdx = findColIndex(headers, ["montant", "sponsoring"], 4);
                    const moyenIdx = findColIndex(headers, ["moyen", "paiement"], 5);
                    const moyenInfoIdx = findColIndex(headers, ["détails / infos paiement", "infos paiement", "détail paiement", "info paiement"], -1);
                    const statusIdx = findColIndex(headers, ["statut", "payé"], 6);

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;
                        const ent = String(r[entIdx] || "").trim();
                        if (!ent) continue;
                        const manName = String(r[manIdx] || "").trim();
                        let manId = "man-fete-rurale";
                        if (manName) {
                            const foundMan = (STATE.manifestations || []).find(m => (m.nom || "").toLowerCase() === manName.toLowerCase());
                            if (foundMan) manId = foundMan.id;
                        }
                        const mont = parseExcelNumValue(r[montIdx]);

                        const isDup = (STATE.feteRuralePartners || []).some(p => 
                            p.manifestation_id === manId && (p.entreprise || "").toLowerCase() === ent.toLowerCase() && Math.abs(Number(p.montant_sponsoring) - mont) < 0.01
                        );
                        if (!isDup) {
                            const moyenInfo = moyenInfoIdx !== -1 ? String(r[moyenInfoIdx] || "").trim() : "";
                            const rawSuivi = String(r[suiviIdx] || "").trim();
                            const packedSuivi = packCommentWithPaymentInfo(rawSuivi, moyenInfo);
                            const newPart = {
                                id: "part-" + Date.now() + Math.random().toString(36).substr(2, 4),
                                manifestation_id: manId,
                                entreprise: ent,
                                contact: String(r[contIdx] || "").trim(),
                                suivi_par: packedSuivi,
                                moyen_payement_info: moyenInfo,
                                montant_sponsoring: mont,
                                moyen_payement: String(r[moyenIdx] || "Chèque").trim(),
                                paye: !String(r[statusIdx] || "Payé").toLowerCase().includes("attente")
                            };
                            STATE.feteRuralePartners.push(newPart);
                            if (isCloudDb()) {
                                db.collection("fete_rurale_partners").doc(newPart.id).set(newPart).catch(err => console.error(err));
                            }
                            countManTx++;
                        }
                    }
                }

                // --- B. General Comptabilité Transactions (Dépenses / Recettes) ---
                else if (nameLower.includes("transaction") || nameLower.includes("compta") || nameLower.includes("dépense") || nameLower.includes("depense") || nameLower.includes("recette") || (sheetIndex === 0 && !nameLower.includes("adhérent") && !nameLower.includes("manifestation") && !nameLower.includes("invest"))) {
                    let forcedType = "";
                    if (nameLower.includes("dépense") || nameLower.includes("depense")) forcedType = "Dépense";
                    else if (nameLower.includes("recette")) forcedType = "Recette";

                    const dateIdx = findColIndex(headers, ["date"], 0);
                    const typeIdx = findColIndex(headers, ["type", "flux"], -1);
                    const catIdx = findColIndex(headers, ["catégorie", "categorie", "rubrique"], typeIdx === -1 ? 1 : 2);
                    const descIdx = findColIndex(headers, ["description", "libellé", "libelle", "objet", "intitulé"], typeIdx === -1 ? 2 : 3);
                    const totalIdx = findColIndex(headers, ["montant", "total", "somme"], typeIdx === -1 ? 3 : 4);
                    const qtyIdx = findColIndex(headers, ["quantité", "quantite", "qte"], typeIdx === -1 ? 4 : 5);
                    const priceIdx = findColIndex(headers, ["unitaire", "prix u"], typeIdx === -1 ? 5 : 6);
                    const moyenIdx = findColIndex(headers, ["moyen", "paiement", "règlement", "mode"], typeIdx === -1 ? 6 : 7);
                    const moyenInfoIdx = findColIndex(headers, ["détails / infos paiement", "infos paiement", "détail paiement", "info paiement"], -1);
                    const statusIdx = findColIndex(headers, ["statut", "état", "etat", "payé"], typeIdx === -1 ? 7 : 8);
                    const chequeNumIdx = findColIndex(headers, ["n°", "num", "numéro"], typeIdx === -1 ? 8 : 9);
                    const chequeEncIdx = findColIndex(headers, ["encaissé", "encaisse", "débité", "debit"], typeIdx === -1 ? 9 : 10);
                    const adhIdx = findColIndex(headers, ["adhérent", "adherant", "adherent", "membre", "client"], typeIdx === -1 ? 10 : 11);
                    const manIdx = findColIndex(headers, ["manifestation", "événement", "evenement", "fête"], typeIdx === -1 ? 11 : 12);
                    const eqIdx = findColIndex(headers, ["équipement", "equipement", "matériel"], typeIdx === -1 ? 12 : 13);

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;

                        const dateRaw = r[dateIdx];
                        const descRaw = r[descIdx];
                        const totalRaw = r[totalIdx];

                        // Skip empty rows where date, desc and amount are all blank
                        if (!dateRaw && !descRaw && (totalRaw === "" || totalRaw === undefined)) continue;

                        const dateStr = parseExcelDateValue(dateRaw);
                        const desc = String(descRaw || "").trim();
                        let typeFlux = forcedType;
                        if (!typeFlux) {
                            const rawType = typeIdx !== -1 ? String(r[typeIdx] || "").trim().toLowerCase() : "";
                            typeFlux = rawType.includes("recette") ? "Recette" : "Dépense";
                        }
                        const catName = String(r[catIdx] || "").trim();
                        let qty = parseExcelNumValue(r[qtyIdx]);
                        let priceUnit = parseExcelNumValue(r[priceIdx]);
                        let totalAmt = parseExcelNumValue(totalRaw);

                        // Automatic amount calculation: totalAmt = qty * priceUnit
                        if (qty > 0 && priceUnit > 0) {
                            totalAmt = Number((qty * priceUnit).toFixed(2));
                        } else if (totalAmt > 0) {
                            if (qty > 0 && (!priceUnit || priceUnit === 0)) {
                                priceUnit = Number((totalAmt / qty).toFixed(2));
                            } else if (priceUnit > 0 && (!qty || qty === 0)) {
                                qty = Math.round(totalAmt / priceUnit) || 1;
                            } else {
                                qty = 1;
                                priceUnit = totalAmt;
                            }
                        } else {
                            qty = qty || 1;
                            priceUnit = priceUnit || 0;
                            totalAmt = Number((qty * priceUnit).toFixed(2));
                        }

                        // Deduplication check: same date, same amount, same description
                        const isDuplicateTx = (STATE.transactions || []).some(t => {
                            const sameDate = t.date_transaction === dateStr;
                            const sameAmt = Math.abs(Number(t.montant) - totalAmt) < 0.01;
                            const sameDesc = (t.description || "").trim().toLowerCase() === desc.trim().toLowerCase();
                            return sameDate && sameAmt && sameDesc;
                        });

                        if (isDuplicateTx) {
                            countSkippedTx++;
                            continue;
                        }
                        const moyenPay = String(r[moyenIdx] || "Chèque").trim();
                        const moyenInfo = moyenInfoIdx !== -1 ? String(r[moyenInfoIdx] || "").trim() : "";
                        const statusStr = String(r[statusIdx] || "Payé").trim();
                        const numCheque = chequeNumIdx !== -1 ? String(r[chequeNumIdx] || "").trim() : "";
                        const chequeEnc = chequeEncIdx !== -1 ? parseExcelBoolValue(r[chequeEncIdx]) : false;
                        const adhRef = adhIdx !== -1 ? String(r[adhIdx] || "").trim() : "";
                        const manRef = manIdx !== -1 ? String(r[manIdx] || "").trim() : "";
                        const eqRef = eqIdx !== -1 ? String(r[eqIdx] || "").trim() : "";

                        // Safe Category resolution / creation
                        let catObj = null;
                        if (catName) {
                            catObj = (STATE.categories || []).find(c => getCatName(c) === catName.toLowerCase());
                            if (!catObj) {
                                catObj = {
                                    id: "cat-" + Date.now() + Math.random().toString(36).substr(2, 4),
                                    nom: catName,
                                    libelle: catName,
                                    type: typeFlux,
                                    code_comptable: "600"
                                };
                                STATE.categories.push(catObj);
                                if (isCloudDb()) {
                                    db.collection("categories").doc(catObj.id).set(catObj).catch(err => console.error(err));
                                }
                            }
                        }
                        const catId = catObj ? catObj.id : (typeFlux === "Recette" ? "cat-1" : "cat-5");

                        // Safe linked objects resolution
                        let adhId = "";
                        if (adhRef) {
                            const refLower = adhRef.toLowerCase();
                            const foundAdh = (STATE.adherents || []).find(a => {
                                const full1 = `${a.nom || ''} ${a.prenom || ''}`.toLowerCase();
                                const full2 = `${a.prenom || ''} ${a.nom || ''}`.toLowerCase();
                                return full1.includes(refLower) || full2.includes(refLower);
                            });
                            if (foundAdh) adhId = foundAdh.id;
                        }

                        let manId = "";
                        if (manRef) {
                            const manLower = manRef.toLowerCase();
                            const foundMan = (STATE.manifestations || []).find(m => (m.nom || "").toLowerCase().includes(manLower));
                            if (foundMan) manId = foundMan.id;
                        }

                        let eqId = "";
                        if (eqRef) {
                            const eqLower = eqRef.toLowerCase();
                            const foundEq = (STATE.sharedEquipments || []).find(e => (e.nom || "").toLowerCase().includes(eqLower));
                            if (foundEq) eqId = foundEq.id;
                        }

                        const newTx = {
                            id: "tx-" + Date.now() + Math.random().toString(36).substr(2, 5),
                            type_flux: typeFlux,
                            date_transaction: dateStr,
                            categorie_id: catId,
                            description: desc,
                            montant: totalAmt,
                            quantite: qty,
                            prix: priceUnit,
                            moyen_payement: moyenPay,
                            moyen_payement_info: moyenInfo,
                            num_recu: moyenInfo,
                            paye: !statusStr.toLowerCase().includes("attente"),
                            num_cheque: numCheque,
                            cheque_encaisse: chequeEnc,
                            adherent_id: adhId,
                            manifestation_id: manId,
                            shared_equipment_id: eqId
                        };

                        STATE.transactions.push(newTx);
                        if (isCloudDb()) {
                            db.collection("transactions").doc(newTx.id).set(newTx).catch(err => console.error(err));
                        }
                        countTx++;
                    }
                }

                // --- C. Adhérents ---
                else if (nameLower.includes("adhérent") || nameLower.includes("adherant") || nameLower.includes("adherent") || nameLower.includes("membre")) {
                    const nomIdx = findColIndex(headers, ["nom"], 0);
                    const prenomIdx = findColIndex(headers, ["prénom", "prenom"], 1);
                    const emailIdx = findColIndex(headers, ["email", "courriel", "mail"], 2);
                    const telIdx = findColIndex(headers, ["téléphone", "telephone", "tél", "tel"], 3);
                    const adrIdx = findColIndex(headers, ["adresse"], 4);
                    const dateAdhIdx = findColIndex(headers, ["adhésion", "adhesion", "date"], 5);
                    const cotisIdx = findColIndex(headers, ["cotisation", "réglée", "reglee", "payé"], 6);
                    const secIdx = findColIndex(headers, ["section", "groupe"], 7);

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;

                        const nom = String(r[nomIdx] || "").trim();
                        const prenom = String(r[prenomIdx] || "").trim();
                        const email = String(r[emailIdx] || "").trim();
                        const tel = String(r[telIdx] || "").trim();
                        const adresse = String(r[adrIdx] || "").trim();
                        const dateAdh = parseExcelDateValue(r[dateAdhIdx]);
                        const cotisReg = parseExcelBoolValue(r[cotisIdx]);
                        const section = String(r[secIdx] || "Général").trim();

                        const nomLower = nom.toLowerCase();
                        const prenomLower = prenom.toLowerCase();
                        const emailLower = email.toLowerCase();

                        if (!nomLower && !prenomLower && !emailLower) continue;

                        const existing = (STATE.adherents || []).find(a => {
                            const aNom = (a.nom || "").toLowerCase();
                            const aPrenom = (a.prenom || "").toLowerCase();
                            const aEmail = (a.email || "").toLowerCase();
                            if (nomLower && prenomLower && aNom === nomLower && aPrenom === prenomLower) return true;
                            if (emailLower && aEmail === emailLower) return true;
                            return false;
                        });

                        if (existing) {
                            if (tel) existing.telephone = tel;
                            if (adresse) existing.adresse = adresse;
                            if (dateAdh) existing.date_adhesion = dateAdh;
                            existing.cotisation_reglee = cotisReg;
                            existing.section = section || existing.section;
                            if (isCloudDb()) {
                                db.collection("adherents").doc(existing.id).set(existing).catch(err => console.error(err));
                            }
                        } else {
                            const newAdh = {
                                id: "adh-" + Date.now() + Math.random().toString(36).substr(2, 4),
                                nom, prenom, email, telephone: tel, adresse, date_adhesion: dateAdh, cotisation_reglee: cotisReg, section
                            };
                            STATE.adherents.push(newAdh);
                            if (isCloudDb()) {
                                db.collection("adherents").doc(newAdh.id).set(newAdh).catch(err => console.error(err));
                            }
                        }
                        countAdh++;
                    }
                }

                // --- D. Manifestations ---
                else if (nameLower.includes("manifestation") || nameLower.includes("événement") || nameLower.includes("fête") || nameLower.includes("event")) {
                    const nomIdx = findColIndex(headers, ["nom", "événement", "evenement", "manifestation"], 0);
                    const debIdx = findColIndex(headers, ["début", "debut", "start"], 1);
                    const finIdx = findColIndex(headers, ["fin", "end"], 2);
                    const descIdx = findColIndex(headers, ["description", "détail", "detail"], 3);
                    const statIdx = findColIndex(headers, ["statut", "état", "etat"], 4);

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;

                        const nom = String(r[nomIdx] || "").trim();
                        if (!nom) continue;

                        const dateDeb = parseExcelDateValue(r[debIdx]);
                        const dateFin = parseExcelDateValue(r[finIdx]);
                        const desc = String(r[descIdx] || "").trim();
                        const statut = String(r[statIdx] || "Terminée").trim();

                        const nomLower = nom.toLowerCase();
                        const existing = (STATE.manifestations || []).find(m => (m.nom || "").toLowerCase() === nomLower);
                        if (existing) {
                            existing.date_debut = dateDeb || existing.date_debut;
                            existing.date_fin = dateFin || existing.date_fin;
                            existing.description = desc || existing.description;
                            existing.statut = statut || existing.statut;
                            if (isCloudDb()) {
                                db.collection("manifestations").doc(existing.id).set(existing).catch(err => console.error(err));
                            }
                        } else {
                            const newMan = {
                                id: "man-" + Date.now() + Math.random().toString(36).substr(2, 4),
                                nom, date_debut: dateDeb, date_fin: dateFin, description: desc, statut
                            };
                            STATE.manifestations.push(newMan);
                            if (isCloudDb()) {
                                db.collection("manifestations").doc(newMan.id).set(newMan).catch(err => console.error(err));
                            }
                        }
                        countMan++;
                    }
                }

                // --- E. Investissements ---
                else if (nameLower.includes("invest") || nameLower.includes("matériel") || nameLower.includes("équipement")) {
                    const libIdx = findColIndex(headers, ["libellé", "libelle", "matériel", "materiel", "nom"], 0);
                    const dateIdx = findColIndex(headers, ["acquisition", "date", "achat"], 1);
                    const montIdx = findColIndex(headers, ["montant", "prix", "coût", "cout"], 2);
                    const durIdx = findColIndex(headers, ["durée", "duree", "amortissement", "ans"], 3);
                    const etatIdx = findColIndex(headers, ["état", "etat"], 4);
                    const moyenIdx = findColIndex(headers, ["moyen", "paiement", "mode"], 5);
                    const numIdx = findColIndex(headers, ["n°", "num", "numéro"], 6);
                    const encIdx = findColIndex(headers, ["encaissé", "encaisse", "débité"], 7);

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;

                        const libelle = String(r[libIdx] || "").trim();
                        if (!libelle) continue;

                        const dateAcq = parseExcelDateValue(r[dateIdx]);
                        const montant = parseExcelNumValue(r[montIdx]);
                        const duree = parseExcelNumValue(r[durIdx]) || 0;
                        const etat = String(r[etatIdx] || "Neuf").trim();
                        const moyen = String(r[moyenIdx] || "Virement").trim();
                        const numCheque = numIdx !== -1 ? String(r[numIdx] || "").trim() : "";
                        const chequeEnc = encIdx !== -1 ? parseExcelBoolValue(r[encIdx]) : false;

                        const newInv = {
                            id: "inv-" + Date.now() + Math.random().toString(36).substr(2, 4),
                            libelle, date_acquisition: dateAcq, montant_achat: montant,
                            duree_amortissement_ans: duree, etat, moyen_payement: moyen,
                            num_cheque: numCheque, cheque_encaisse: chequeEnc
                        };
                        STATE.investissements.push(newInv);
                        if (isCloudDb()) {
                            db.collection("investissements").doc(newInv.id).set(newInv).catch(err => console.error(err));
                        }
                        countInv++;
                    }
                }

                // --- F. Stock & Buvette (Produits) ---
                else if (nameLower.includes("stock") || nameLower.includes("produit") || nameLower.includes("buvette")) {
                    const nomIdx = findColIndex(headers, ["article", "boisson", "nom", "produit"], 0);
                    const catIdx = findColIndex(headers, ["catégorie", "categorie"], 1);
                    const prixIdx = findColIndex(headers, ["prix", "vente", "unitaire"], 2);
                    const qteIdx = findColIndex(headers, ["quantité", "quantite", "stock"], 3);
                    const uniteIdx = findColIndex(headers, ["unité", "unite"], 4);
                    const contIdx = findColIndex(headers, ["contenance"], 5);
                    const seuilIdx = findColIndex(headers, ["seuil", "alerte"], 6);

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;
                        const nom = String(r[nomIdx] || "").trim();
                        if (!nom) continue;
                        const catStock = String(r[catIdx] || "Boissons").trim();
                        const prix = parseExcelNumValue(r[prixIdx]);
                        const qte = parseExcelNumValue(r[qteIdx]);
                        const unite = String(r[uniteIdx] || "bouteille").trim();
                        const cont = String(r[contIdx] || "").trim();
                        const seuil = parseExcelNumValue(r[seuilIdx]) || 5;

                        const existing = (STATE.produits || []).find(p => (p.nom_boisson || "").toLowerCase() === nom.toLowerCase());
                        if (existing) {
                            existing.prix = prix || existing.prix;
                            existing.quantite_stock = qte;
                            existing.seuil_alerte = seuil;
                            if (catStock) existing.categorie_stock = catStock;
                            if (isCloudDb()) {
                                db.collection("produits").doc(existing.id).set(existing).catch(err => console.error(err));
                            }
                        } else {
                            const newProd = {
                                id: "prod-" + Date.now() + Math.random().toString(36).substr(2, 4),
                                nom_boisson: nom,
                                categorie_stock: catStock,
                                prix,
                                quantite_stock: qte,
                                unite,
                                contenance: cont,
                                seuil_alerte: seuil
                            };
                            STATE.produits.push(newProd);
                            if (isCloudDb()) {
                                db.collection("produits").doc(newProd.id).set(newProd).catch(err => console.error(err));
                            }
                        }
                        countProd++;
                    }
                }

                // --- G. Paramètres & Configuration ---
                else if (nameLower.includes("paramètre") || nameLower.includes("parametre") || nameLower.includes("configuration")) {
                    const keyIdx = findColIndex(headers, ["paramètre", "parametre", "clé", "cle", "intitulé"], 1);
                    const valIdx = findColIndex(headers, ["valeur"], 2);

                    let emitter = typeof getEmitterInfo === 'function' ? { ...getEmitterInfo() } : {};
                    let emitterChanged = false;

                    for (let i = 1; i < rows.length; i++) {
                        const r = rows[i];
                        if (!r || r.length === 0) continue;
                        const key = String(r[keyIdx] || "").toLowerCase().trim();
                        const val = String(r[valIdx] || "").trim();
                        if (!key || !val) continue;

                        if (key.includes("nom de l'association") || key === "nom") { emitter.nom = val; emitterChanged = true; }
                        else if (key.includes("statut juridique") || key === "status") { emitter.status = val; emitterChanged = true; }
                        else if (key.includes("adresse")) { emitter.adresse = val; emitterChanged = true; }
                        else if (key.includes("email")) { emitter.email = val; emitterChanged = true; }
                        else if (key.includes("téléphone") || key.includes("telephone")) { emitter.phone = val; emitterChanged = true; }
                        else if (key.includes("siret")) { emitter.siret = val; emitterChanged = true; }
                        else if (key.includes("iban")) { emitter.iban = val; emitterChanged = true; }
                        else if (key.includes("cotisation")) {
                            const numVal = parseExcelNumValue(val);
                            if (numVal > 0 && typeof saveCotisationAmountSetting === 'function') {
                                saveCotisationAmountSetting(numVal);
                            }
                        }
                    }

                    if (emitterChanged) {
                        STATE.emitterInfo = emitter;
                        localStorage.setItem("foyer_emitter_info", JSON.stringify(emitter));
                        if (isCloudDb()) {
                            db.collection("settings").doc("emitter").set(emitter).catch(err => console.error(err));
                        }
                        if (typeof initEmitterSettings === 'function') initEmitterSettings();
                    }
                }
            });

            if (dbMode === 'local') {
                saveState();
            }

            refreshAllViews();

            alert(`✅ Importation Excel terminée avec succès !\n\nRécapitulatif des données importées :\n• ${countTx} transactions comptables (${countSkippedTx} ignorées car déjà existantes)\n• ${countManTx} écritures de manifestations (dépenses, relèves, stands, sponsors)\n• ${countAdh} adhérents importés/mis à jour\n• ${countMan} manifestations importées/mises à jour\n• ${countInv} investissements importés/mis à jour\n• ${countProd} produits de stock/buvette`);
        } catch(err) {
            console.error("Erreur d'importation Excel:", err);
            alert("Erreur lors de la lecture du fichier Excel : " + err.message);
        }
    };
    reader.readAsArrayBuffer(file);
}

async function resetDatabaseForTesting(mode = 'transactions') {
    const isTransactionsOnly = mode === 'transactions';
    const isTotal = mode === 'total';

    let confirmMessage = "";
    let collectionsToClear = [];
    let successMessage = "";

    if (isTransactionsOnly) {
        confirmMessage = "⚠️ ATTENTION RÉINITIALISATION (RAZ TRANSACTIONS UNIQUEMENT) :\n\nVoulez-vous effacer UNIQUEMENT les transactions comptables ?\n\nVos manifestations (ex: Loto), vos adhérents, investissements, catégories et paramètres seront STRICTEMENT CONSERVÉS.\n\nConfirmer la suppression des transactions ?";
        collectionsToClear = ["transactions"];
        successMessage = "🧹 Remise à Zéro des Transactions effectuée !\n\nToutes les transactions comptables ont été effacées.\nVos manifestations, adhérents et paramètres restent 100% intacts.";
    } else if (isTotal) {
        confirmMessage = "🔥 ATTENTION RÉINITIALISATION TOTALE (RAZ TOTALE) :\n\nVoulez-vous vraiment effacer TOUTES les données de la base ?\n• Transactions comptables\n• Manifestations & Stands\n• Adhérents & Cotisations\n• Investissements & Notes\n\nVos paramètres (catégories, profils, équipements partagés) seront conservés.\n\nConfirmer l'effacement TOTAL ?";
        collectionsToClear = ["transactions", "investissements", "manifestations", "feteRuraleStands", "feteRuraleReceipts", "feteRuraleExpenses", "feteRuralePartners", "adherents", "notes", "reservations"];
        if (salleStorageMode === 'table') {
            collectionsToClear.push("salleReservations");
        }
        successMessage = "🔥 Remise à Zéro TOTALE effectuée !\n\nToutes les transactions, manifestations, adhérents et notes ont été effacés de la base.\nVos paramètres et catégories restent conservés.";
    } else {
        confirmMessage = "⚠️ ATTENTION RÉINITIALISATION (RAZ COMPTA & MANIFESTATIONS) :\n\nVoulez-vous effacer les données de Comptabilité (transactions, investissements) ET de Manifestations ?\n\nVos adhérents, catégories et paramètres seront STRICTEMENT CONSERVÉS.\n\nConfirmer l'effacement ?";
        collectionsToClear = ["transactions", "investissements", "manifestations", "feteRuraleStands", "feteRuraleReceipts", "feteRuraleExpenses", "feteRuralePartners"];
        successMessage = "🧹 Remise à Zéro de la Compta et des Manifestations effectuée !\n\nLes transactions, investissements et manifestations ont été effacés.\nTous vos adhérents, profils et paramètres ont été conservés intacts.";
    }

    if (!confirm(confirmMessage)) return;

    // 1. Clear Local State in Memory immediately
    STATE.transactions = [];
    if (!isTransactionsOnly) {
        STATE.investissements = [];
        STATE.manifestations = [];
        STATE.feteRuraleStands = [];
        STATE.feteRuraleReceipts = [];
        STATE.feteRuraleExpenses = [];
        STATE.feteRuralePartners = [];
    }
    if (isTotal) {
        STATE.adherents = [];
        STATE.notes = [];
        STATE.reservations = [];
        STATE.salleReservations = [];
    }

    // Always update LocalStorage cache
    saveState();

    // 2. Perform fast & complete delete in Cloud DB if active
    if (isCloudDb() && window.db) {
        try {
            if (window.supabaseClient) {
                for (const colName of collectionsToClear) {
                    const tbl = getTableName(colName);
                    await window.supabaseClient.from(tbl).delete().neq('id', '___never___');
                }
                if (isTotal && salleStorageMode === 'settings_fallback') {
                    await db.collection("settings").doc("salle_reservations").set({ items: [] });
                }
            } else {
                for (const colName of collectionsToClear) {
                    const snapshot = await db.collection(colName).get();
                    if (!snapshot.empty) {
                        const batchSize = 400;
                        let batch = db.batch();
                        let count = 0;
                        for (const doc of snapshot.docs) {
                            batch.delete(doc.ref);
                            count++;
                            if (count % batchSize === 0) {
                                await batch.commit();
                                batch = db.batch();
                            }
                        }
                        if (count % batchSize !== 0) {
                            await batch.commit();
                        }
                    }
                }
            }
        } catch (err) {
            console.error("Erreur lors de la suppression Cloud:", err);
            alert("Erreur lors de la suppression sur le serveur : " + err.message);
        }
    }

    // 3. Refresh UI views
    refreshAllViews();

    alert(successMessage);
}

// ============================================================================
// --- 30. MODULE DE RAPPROCHEMENT BANCAIRE AUTOMATIQUE (RELEVÉ CSV) ---
// ============================================================================

let BANK_RECON_STATE = {
    active: false,
    fileName: "",
    rawOperations: [],
    minDate: null,
    maxDate: null,
    totalDebit: 0,
    totalCredit: 0,
    matched: [],         // { bankOp, tx, score, status: "OK" | "A_POINTER" }
    missingInCompta: [], // bankOp with no compta match
    unmatchedCompta: []  // compta tx in date range not found on statement
};

function handleBankCsvDragOver(e) {
    e.preventDefault();
    e.stopPropagation();
    const zone = document.getElementById("bank-csv-drop-zone");
    if (zone) zone.style.borderColor = "var(--success)";
}

function handleBankCsvDragLeave(e) {
    e.preventDefault();
    e.stopPropagation();
    const zone = document.getElementById("bank-csv-drop-zone");
    if (zone) zone.style.borderColor = "#3b82f6";
}

function handleBankCsvDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    const zone = document.getElementById("bank-csv-drop-zone");
    if (zone) zone.style.borderColor = "#3b82f6";
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files.length > 0) {
        processBankCsvFile(dt.files[0]);
    }
}

function handleBankCsvFileInput(e) {
    const file = e.target.files && e.target.files[0];
    if (file) {
        processBankCsvFile(file);
    }
    e.target.value = "";
}

async function processBankCsvFile(file) {
    try {
        const text = await readBankFileAsText(file);
        const parsed = parseBankCsvContent(text);

        if (!parsed.operations || parsed.operations.length === 0) {
            alert("Aucune opération bancaire n'a pu être extraite du fichier CSV.\nVeuillez vérifier que le fichier contient bien des lignes d'opérations avec Date et Débit/Crédit ou Montant.");
            return;
        }

        BANK_RECON_STATE.active = true;
        BANK_RECON_STATE.fileName = file.name || "Releve_Bancaire.csv";
        BANK_RECON_STATE.rawOperations = parsed.operations;
        BANK_RECON_STATE.totalDebit = parsed.totalDebit;
        BANK_RECON_STATE.totalCredit = parsed.totalCredit;

        executeBankReconciliation();
        renderBankReconciliationView();

        const outContainer = document.getElementById("bank-reconcile-output");
        const topActions = document.getElementById("bank-reconcile-top-actions");
        if (outContainer) outContainer.style.display = "block";
        if (topActions) topActions.style.display = "inline-flex";

        // Default to first subtab
        switchBankSubTab(BANK_RECON_STATE.missingInCompta.length > 0 ? 'missing' : (BANK_RECON_STATE.matched.some(m => m.status === 'A_POINTER') ? 'topoint' : 'matched'));

    } catch (err) {
        console.error("Bank CSV Parse Error:", err);
        alert("Erreur lors de la lecture du fichier bancaire : " + err.message);
    }
}

function readBankFileAsText(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const buffer = e.target.result;
            try {
                // Try UTF-8 first
                const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
                resolve(utf8Decoder.decode(buffer));
            } catch (err) {
                // Fallback to windows-1252 (ANSI / ISO-8859-1 extended)
                const winDecoder = new TextDecoder('windows-1252');
                resolve(winDecoder.decode(buffer));
            }
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
}

function parseBankCsvContent(text) {
    const rows = [];
    let currentRow = [];
    let currentCell = "";
    let insideQuotes = false;

    // Detect delimiter
    let sep = ";";
    const sample = text.slice(0, 2000);
    const countSemi = (sample.match(/;/g) || []).length;
    const countComma = (sample.match(/,/g) || []).length;
    const countTab = (sample.match(/\t/g) || []).length;
    if (countTab > countSemi && countTab > countComma) sep = "\t";
    else if (countComma > countSemi) sep = ",";

    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        const next = text[i + 1];

        if (c === '"') {
            if (insideQuotes && next === '"') {
                currentCell += '"';
                i++;
            } else {
                insideQuotes = !insideQuotes;
            }
        } else if (c === sep && !insideQuotes) {
            currentRow.push(currentCell.trim());
            currentCell = "";
        } else if ((c === '\r' || c === '\n') && !insideQuotes) {
            if (c === '\r' && next === '\n') i++;
            currentRow.push(currentCell.trim());
            currentCell = "";
            if (currentRow.some(cell => cell.length > 0)) {
                rows.push(currentRow);
            }
            currentRow = [];
        } else {
            currentCell += c;
        }
    }
    if (currentCell.length > 0 || currentRow.length > 0) {
        currentRow.push(currentCell.trim());
        if (currentRow.some(cell => cell.length > 0)) rows.push(currentRow);
    }

    // Header discovery
    let headerIdx = -1;
    let colDate = -1, colLibelle = -1, colDebit = -1, colCredit = -1, colMontant = -1;

    for (let i = 0; i < Math.min(35, rows.length); i++) {
        const row = rows[i].map(c => c.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
        const dIdx = row.findIndex(c => c.includes("date"));
        const debIdx = row.findIndex(c => c.includes("debit"));
        const credIdx = row.findIndex(c => c.includes("credit"));
        const mntIdx = row.findIndex(c => c.includes("montant"));

        if (dIdx !== -1 && (debIdx !== -1 || mntIdx !== -1)) {
            headerIdx = i;
            colDate = dIdx;
            colDebit = debIdx;
            colCredit = credIdx;
            colMontant = mntIdx;
            colLibelle = row.findIndex((c, idx) => idx !== colDate && !c.includes("date") && (c.includes("libelle") || c.includes("designation") || c.includes("description") || c.includes("detail") || c.includes("operation")));
            break;
        }
    }

    if (headerIdx === -1) {
        colDate = 0;
        colLibelle = 1;
        colMontant = 2;
        headerIdx = 0;
    }

    const operations = [];
    let totalDebit = 0;
    let totalCredit = 0;

    for (let i = headerIdx + 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.length <= colDate) continue;

        const rawDate = r[colDate];
        const isoDate = parseFrenchBankDate(rawDate);
        if (!isoDate) continue;

        const rawLibelle = (colLibelle !== -1 && colLibelle < r.length) ? (r[colLibelle] || "") : "";
        const cleanLibelle = rawLibelle.replace(/\r?\n+/g, " - ").replace(/\s+/g, " ").trim();

        let amount = 0;
        let type = "Dépense";

        if (colDebit !== -1 && colCredit !== -1 && colDebit < r.length) {
            const dVal = parseBankAmount(r[colDebit]);
            const cVal = colCredit < r.length ? parseBankAmount(r[colCredit]) : 0;
            if (dVal !== 0) {
                amount = Math.abs(dVal);
                type = "Dépense";
                totalDebit += amount;
            } else if (cVal !== 0) {
                amount = Math.abs(cVal);
                type = "Recette";
                totalCredit += amount;
            }
        } else if (colMontant !== -1 && colMontant < r.length) {
            const mVal = parseBankAmount(r[colMontant]);
            amount = Math.abs(mVal);
            type = mVal < 0 ? "Dépense" : "Recette";
            if (mVal < 0) totalDebit += amount;
            else totalCredit += amount;
        }

        if (amount > 0) {
            let chequeNum = null;
            const chqMatch = cleanLibelle.match(/ch[eèé]que.*?([0-9]{5,7})/i);
            if (chqMatch) {
                chequeNum = chqMatch[1];
            }

            operations.push({
                id: "bop_" + i + "_" + Math.random().toString(36).substr(2, 4),
                index: operations.length,
                date: isoDate,
                rawDate,
                libelle: cleanLibelle || "Opération bancaire",
                amount: Math.round(amount * 100) / 100,
                type,
                chequeNum
            });
        }
    }

    return { operations, totalDebit, totalCredit };
}

function parseBankAmount(val) {
    if (!val) return 0;
    const s = String(val).replace(/[\s\u00A0\u202F€]/g, "").replace(",", ".");
    return parseFloat(s) || 0;
}

function parseFrenchBankDate(val) {
    if (!val) return null;
    const clean = String(val).trim();
    const parts = clean.split(/[\/\-\.]/);
    if (parts.length === 3) {
        if (parts[0].length === 4) {
            return `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
        }
        return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
    }
    return null;
}

function formatBankDisplayDate(val) {
    if (!val) return "--";
    const clean = String(val).trim();
    const parts = clean.split(/[-/]/);
    if (parts.length === 3 && parts[0].length === 4) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return clean;
}

function escapeBankHtml(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function getBankCategoryLibelle(catId) {
    if (!catId) return "";
    const cat = (STATE.categories || []).find(c => c.id === catId);
    return cat ? cat.libelle : "";
}

function executeBankReconciliation() {
    if (!BANK_RECON_STATE.active || !BANK_RECON_STATE.rawOperations) return;

    BANK_RECON_STATE.matched = [];
    BANK_RECON_STATE.unmatchedCompta = [];
    BANK_RECON_STATE.missingInCompta = [];

    const bankOps = BANK_RECON_STATE.rawOperations;

    // Build unified compta list: transactions + manifestation expenses & partners
    const txs = (STATE.transactions || []).map(t => {
        let manifNom = "";
        if (t.manifestation_id) {
            const m = (STATE.manifestations || []).find(man => man.id === t.manifestation_id);
            if (m) manifNom = m.nom;
        }
        return {
            ...t,
            _origin: "transaction",
            _manifestationNom: manifNom
        };
    });

    const existingTxIds = new Set(txs.map(t => t.id));

    // Manifestation expenses not already represented in STATE.transactions
    (STATE.feteRuraleExpenses || []).forEach(e => {
        const linkedId = e.transaction_id || e.reserve_transaction_id;
        if (!linkedId || !existingTxIds.has(linkedId)) {
            let manifNom = "";
            const m = (STATE.manifestations || []).find(man => man.id === e.manifestation_id);
            if (m) manifNom = m.nom;

            txs.push({
                id: e.id,
                date_transaction: e.date,
                date: e.date,
                description: (e.description || "Dépense manifestation") + (manifNom ? ` (${manifNom})` : ""),
                type_flux: "Dépense",
                type: "Dépense",
                montant: Math.abs(Number(e.montant) || 0),
                prix: Math.abs(Number(e.montant) || 0),
                paye: !!e.paye,
                rapproche: isTransactionRapproche(e),
                statut: e.statut || (e.rapproche ? "Rapproché" : (e.paye ? "Payé" : "À payer")),
                moyen_payement: e.moyen_payement || "Chèque",
                num_cheque: e.num_cheque || "",
                cheque_encaisse: !!e.cheque_encaisse,
                categorie_id: e.categorie || "",
                manifestation_id: e.manifestation_id || "",
                _origin: "feteExpense",
                _rawExpense: e,
                _manifestationNom: manifNom
            });
        }
    });

    // Manifestation partners (sponsoring receipts) not already represented in transactions
    (STATE.feteRuralePartners || []).forEach(p => {
        if (p.paye && (!p.transaction_id || !existingTxIds.has(p.transaction_id))) {
            let manifNom = "";
            const m = (STATE.manifestations || []).find(man => man.id === p.manifestation_id);
            if (m) manifNom = m.nom;

            txs.push({
                id: p.id,
                date_transaction: p.date_encaissement || p.date || formatDate(new Date()),
                date: p.date_encaissement || p.date || formatDate(new Date()),
                description: `Sponsoring : ${p.entreprise || "Partenaire"}` + (manifNom ? ` (${manifNom})` : ""),
                type_flux: "Recette",
                type: "Recette",
                montant: Math.abs(Number(p.montant_sponsoring) || 0),
                prix: Math.abs(Number(p.montant_sponsoring) || 0),
                paye: !!p.paye,
                rapproche: isTransactionRapproche(p),
                statut: p.statut || (p.rapproche ? "Rapproché" : "Financement Reçu"),
                moyen_payement: p.moyen_payement || "Virement",
                num_cheque: p.num_cheque || "",
                cheque_encaisse: !!p.cheque_encaisse,
                categorie_id: "partenaires",
                manifestation_id: p.manifestation_id || "",
                _origin: "fetePartner",
                _rawPartner: p,
                _manifestationNom: manifNom
            });
        }
    });

    const matchedTxIds = new Set();
    const matched = [];
    const missingInCompta = [];
    const unmatchedCompta = [];

    let minDate = "9999-99-99";
    let maxDate = "0000-00-00";

    for (const op of bankOps) {
        if (op.date < minDate) minDate = op.date;
        if (op.date > maxDate) maxDate = op.date;

        const opDate = new Date(op.date);
        let bestTx = null;
        let bestScore = -1;

        for (const tx of txs) {
            if (matchedTxIds.has(tx.id)) continue;

            const txFlux = (tx.type_flux || tx.type || "Dépense").toLowerCase();
            if (txFlux !== op.type.toLowerCase()) continue;

            const txAmt = Math.round(Number(tx.montant || tx.prix || 0) * 100) / 100;
            if (Math.abs(txAmt - op.amount) > 0.05) continue;

            const txDateStr = tx.date_transaction || tx.date;
            const txDate = txDateStr ? new Date(txDateStr) : opDate;
            const dayDiff = Math.abs((opDate - txDate) / (1000 * 60 * 60 * 24));

            let score = 0;
            const hasChqMatch = op.chequeNum && tx.num_cheque && String(tx.num_cheque).includes(op.chequeNum);

            if (hasChqMatch) {
                // Cheque match with exact number: very high confidence
                score = 100 - Math.min(dayDiff / 10, 20); // 80 - 100
            } else if (dayDiff <= 60) {
                score = 70 - (dayDiff / 60) * 20; // 50 - 70
            } else if (dayDiff <= 180 && op.chequeNum) {
                score = 50;
            }

            if (score > bestScore) {
                bestScore = score;
                bestTx = tx;
            }
        }

        if (bestTx && bestScore >= 50) {
            matchedTxIds.add(bestTx.id);
            const needsPointing = !bestTx.paye || (bestTx.moyen_payement === "Chèque" && !bestTx.cheque_encaisse);
            if (!needsPointing) {
                bestTx.rapproche = true;
                if (!bestTx.statut || bestTx.statut === "Payé") {
                    bestTx.statut = "Rapproché";
                }
                if (bestTx._rawExpense) {
                    bestTx._rawExpense.rapproche = true;
                    bestTx._rawExpense.statut = "Rapproché";
                    bestTx._rawExpense.paye = true;
                }
                if (bestTx._rawPartner) {
                    bestTx._rawPartner.rapproche = true;
                    bestTx._rawPartner.statut = "Rapproché";
                    bestTx._rawPartner.paye = true;
                }
            }
            matched.push({
                bankOp: op,
                tx: bestTx,
                score: Math.round(bestScore),
                status: needsPointing ? "A_POINTER" : "OK"
            });
        } else {
            missingInCompta.push(op);
        }
    }

    // Look for transactions in statement period that haven't appeared on bank statement
    for (const tx of txs) {
        if (matchedTxIds.has(tx.id)) continue;
        const txDate = tx.date_transaction || tx.date;
        if (txDate && txDate >= minDate && txDate <= maxDate) {
            if (isTransactionRapproche(tx)) {
                // Already confirmed / manually validated as "C'est bon"
                matched.push({
                    bankOp: {
                        date: txDate,
                        libelle: tx.description || "Écriture validée (C'est bon)",
                        amount: Math.abs(Number(tx.montant || tx.prix || 0)),
                        type: tx.type_flux || tx.type || "Dépense"
                    },
                    tx: tx,
                    score: 100,
                    status: "OK",
                    manual: true
                });
                matchedTxIds.add(tx.id);
            } else {
                unmatchedCompta.push(tx);
            }
        }
    }

    BANK_RECON_STATE.minDate = minDate !== "9999-99-99" ? minDate : null;
    BANK_RECON_STATE.maxDate = maxDate !== "0000-00-00" ? maxDate : null;
    BANK_RECON_STATE.matched = matched;
    BANK_RECON_STATE.missingInCompta = missingInCompta;
    BANK_RECON_STATE.unmatchedCompta = unmatchedCompta;
}

function renderBankReconciliationView() {
    if (!BANK_RECON_STATE.active) return;

    const matchedOk = BANK_RECON_STATE.matched.filter(m => m.status === "OK");
    const toPoint = BANK_RECON_STATE.matched.filter(m => m.status === "A_POINTER");
    const missing = BANK_RECON_STATE.missingInCompta;
    const unmatched = BANK_RECON_STATE.unmatchedCompta;

    // KPI Counters
    const totalOpsEl = document.getElementById("kpi-bank-total-ops");
    if (totalOpsEl) totalOpsEl.innerText = BANK_RECON_STATE.rawOperations.length;

    const periodEl = document.getElementById("kpi-bank-period");
    if (periodEl && BANK_RECON_STATE.minDate && BANK_RECON_STATE.maxDate) {
        periodEl.innerText = `Du ${formatBankDisplayDate(BANK_RECON_STATE.minDate)} au ${formatBankDisplayDate(BANK_RECON_STATE.maxDate)}`;
    }

    const matchedEl = document.getElementById("kpi-bank-matched");
    if (matchedEl) matchedEl.innerText = matchedOk.length;

    const toPointEl = document.getElementById("kpi-bank-to-point");
    if (toPointEl) toPointEl.innerText = toPoint.length;

    const missingEl = document.getElementById("kpi-bank-missing");
    if (missingEl) missingEl.innerText = missing.length;

    const unmatEl = document.getElementById("kpi-bank-unmatched-compta");
    if (unmatEl) unmatEl.innerText = unmatched.length;

    // Subtab Counters
    const cntMiss = document.getElementById("tab-cnt-missing");
    if (cntMiss) cntMiss.innerText = missing.length;
    const cntPt = document.getElementById("tab-cnt-topoint");
    if (cntPt) cntPt.innerText = toPoint.length;
    const cntUn = document.getElementById("tab-cnt-unmatched");
    if (cntUn) cntUn.innerText = unmatched.length;
    const cntMat = document.getElementById("tab-cnt-matched");
    if (cntMat) cntMat.innerText = matchedOk.length;

    // Render Table 1: Missing in compta
    const tbodyMiss = document.getElementById("bank-table-missing");
    if (tbodyMiss) {
        if (missing.length === 0) {
            tbodyMiss.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 24px; color: var(--success); font-weight: 600;">🎉 Bravo ! Aucune opération manquante. Toutes les lignes du relevé ont été trouvées en comptabilité.</td></tr>`;
        } else {
            tbodyMiss.innerHTML = missing.map((op, idx) => {
                const typeBadge = op.type === "Dépense"
                    ? `<span class="badge badge-danger" style="font-size: 0.78rem;">Dépense</span>`
                    : `<span class="badge badge-success" style="font-size: 0.78rem;">Recette</span>`;
                const chqBadge = op.chequeNum
                    ? `<span style="font-size: 0.75rem; background: rgba(99, 102, 241, 0.15); color: var(--primary); padding: 2px 6px; border-radius: 4px; margin-left: 6px; font-weight: 600;">Chèque n° ${op.chequeNum}</span>`
                    : "";
                const amtColor = op.type === "Dépense" ? "var(--danger)" : "var(--success)";
                const amtSign = op.type === "Dépense" ? "-" : "+";

                return `
                    <tr>
                        <td style="font-weight: 600; white-space: nowrap;">${formatBankDisplayDate(op.date)}</td>
                        <td>${typeBadge}</td>
                        <td style="max-width: 320px; font-size: 0.88rem; word-break: break-word;">
                            ${escapeBankHtml(op.libelle)} ${chqBadge}
                        </td>
                        <td style="font-weight: 700; color: ${amtColor}; white-space: nowrap;">
                            ${amtSign} ${op.amount.toFixed(2)} €
                        </td>
                        <td style="text-align: center;">
                            <button type="button" class="btn btn-primary" onclick="quickCreateTransactionFromBank(${idx})" style="padding: 5px 10px; font-size: 0.8rem; width: 100%;">
                                <i data-lucide="plus" style="width: 14px; height: 14px;"></i> Ajouter
                            </button>
                        </td>
                    </tr>
                `;
            }).join("");
        }
    }

    // Render Table 2: To Point
    const tbodyPt = document.getElementById("bank-table-topoint");
    if (tbodyPt) {
        if (toPoint.length === 0) {
            tbodyPt.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 24px; color: var(--text-muted); font-size: 0.9rem;">Aucun chèque ou règlement en attente de pointage.</td></tr>`;
        } else {
            tbodyPt.innerHTML = toPoint.map(item => {
                const op = item.bankOp;
                const tx = item.tx;
                const chqStr = tx.num_cheque ? ` (Chèque n° ${tx.num_cheque})` : (op.chequeNum ? ` (Chèque n° ${op.chequeNum})` : "");
                const catStr = getBankCategoryLibelle(tx.categorie_id) || tx.categorie_nom || "Général";
                const manifBadge = tx._manifestationNom ? `<span class="badge" style="background: rgba(245, 158, 11, 0.15); color: #d97706; border: 1px solid rgba(245, 158, 11, 0.3); font-size: 0.72rem; margin-right: 4px; display: inline-flex; align-items: center; gap: 3px;">🎪 ${escapeBankHtml(tx._manifestationNom)}</span>` : "";

                return `
                    <tr>
                        <td style="font-weight: 600; white-space: nowrap;">${formatBankDisplayDate(op.date)}</td>
                        <td style="max-width: 250px; font-size: 0.85rem; word-break: break-word;">${escapeBankHtml(op.libelle)}</td>
                        <td style="font-weight: 700; color: ${op.type === "Dépense" ? "var(--danger)" : "var(--success)"}; white-space: nowrap;">
                            ${op.amount.toFixed(2)} €
                        </td>
                        <td style="font-size: 0.85rem;">
                            ${manifBadge}<strong>${escapeBankHtml(tx.description || catStr)}</strong>${chqStr}<br>
                            <span style="font-size: 0.75rem; color: var(--text-muted);">Saisie le ${formatBankDisplayDate(tx.date_transaction || tx.date)} (${catStr})</span>
                        </td>
                        <td style="text-align: center;">
                            <button type="button" class="btn btn-success" onclick="quickPointBankTransaction('${tx.id}', '${op.date}')" style="padding: 5px 10px; font-size: 0.8rem; width: 100%;">
                                <i data-lucide="check" style="width: 14px; height: 14px;"></i> Pointer
                            </button>
                        </td>
                    </tr>
                `;
            }).join("");
        }
    }

    // Render Table 3: Unmatched Compta
    const tbodyUn = document.getElementById("bank-table-unmatched");
    if (tbodyUn) {
        if (unmatched.length === 0) {
            tbodyUn.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 24px; color: var(--success); font-weight: 600;">🎉 Parfait ! Toutes les écritures comptables de la période ont été rapprochées ou validées.</td></tr>`;
        } else {
            tbodyUn.innerHTML = unmatched.map(tx => {
                const flux = tx.type_flux || tx.type || "Dépense";
                const typeBadge = flux === "Dépense"
                    ? `<span class="badge badge-danger" style="font-size: 0.78rem;">Dépense</span>`
                    : `<span class="badge badge-success" style="font-size: 0.78rem;">Recette</span>`;
                const catStr = getBankCategoryLibelle(tx.categorie_id) || tx.categorie_nom || "Général";
                const amt = Number(tx.montant || tx.prix || 0);
                const manifBadge = tx._manifestationNom ? `<span class="badge" style="background: rgba(245, 158, 11, 0.15); color: #d97706; border: 1px solid rgba(245, 158, 11, 0.3); font-size: 0.72rem; margin-right: 4px; display: inline-flex; align-items: center; gap: 3px;">🎪 ${escapeBankHtml(tx._manifestationNom)}</span>` : "";

                let statusText = "Non débité";
                if (tx.moyen_payement === "Chèque") {
                    statusText = tx.cheque_encaisse ? "Chèque (non vu)" : "Chèque non encaissé";
                }

                return `
                    <tr>
                        <td style="font-weight: 600; white-space: nowrap;">${formatBankDisplayDate(tx.date_transaction || tx.date)}</td>
                        <td>${typeBadge}</td>
                        <td style="max-width: 250px; font-size: 0.85rem;">${manifBadge}${escapeBankHtml(tx.description || catStr)}</td>
                        <td style="font-size: 0.85rem;">${escapeBankHtml(tx.moyen_payement || "Chèque")} ${tx.num_cheque ? `n° ${tx.num_cheque}` : ""}</td>
                        <td style="font-weight: 700; white-space: nowrap;">${amt.toFixed(2)} €</td>
                        <td>
                            <span class="badge badge-warning" style="font-size: 0.75rem; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;" onclick="markComptaTransactionAsGood('${tx.id}')" title="Cliquer pour valider : C'est bon (Rapproché)">
                                ${statusText} • <i data-lucide="check" style="width: 12px; height: 12px;"></i>
                            </span>
                        </td>
                        <td style="text-align: center;">
                            <button type="button" class="btn btn-success" onclick="markComptaTransactionAsGood('${tx.id}')" style="padding: 5px 12px; font-size: 0.8rem; width: 100%; white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; gap: 4px;" title="Valider cette écriture comme conforme et rapprochée">
                                <i data-lucide="check" style="width: 14px; height: 14px;"></i> C'est bon
                            </button>
                        </td>
                    </tr>
                `;
            }).join("");
        }
    }

    // Render Table 4: Matched
    const tbodyMat = document.getElementById("bank-table-matched");
    if (tbodyMat) {
        if (matchedOk.length === 0) {
            tbodyMat.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 24px; color: var(--text-muted); font-size: 0.9rem;">Aucune opération rapprochée pour le moment.</td></tr>`;
        } else {
            tbodyMat.innerHTML = matchedOk.map(item => {
                const op = item.bankOp;
                const tx = item.tx;
                const catStr = getBankCategoryLibelle(tx.categorie_id) || tx.categorie_nom || "Général";
                const isManual = !!item.manual;
                const manifBadge = tx._manifestationNom ? `<span class="badge" style="background: rgba(245, 158, 11, 0.15); color: #d97706; border: 1px solid rgba(245, 158, 11, 0.3); font-size: 0.72rem; margin-right: 4px; display: inline-flex; align-items: center; gap: 3px;">🎪 ${escapeBankHtml(tx._manifestationNom)}</span>` : "";
                const statusBadge = isManual
                    ? `<span class="badge badge-success" style="font-size: 0.75rem; background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.35);">✅ Validé (C'est bon)</span>`
                    : `<span class="badge badge-success" style="font-size: 0.75rem;">✅ Rapproché</span>`;

                return `
                    <tr>
                        <td style="font-weight: 600; white-space: nowrap;">${formatBankDisplayDate(op.date)}</td>
                        <td style="max-width: 220px; font-size: 0.85rem; word-break: break-word;">${escapeBankHtml(op.libelle)}</td>
                        <td style="font-weight: 700; color: ${op.type === "Dépense" ? "var(--danger)" : "var(--success)"}; white-space: nowrap;">
                            ${op.amount.toFixed(2)} €
                        </td>
                        <td style="font-size: 0.85rem; max-width: 220px;">${manifBadge}${escapeBankHtml(tx.description || catStr)}</td>
                        <td style="font-size: 0.85rem; white-space: nowrap;">${formatBankDisplayDate(tx.date_transaction || tx.date)}</td>
                        <td>${statusBadge}</td>
                    </tr>
                `;
            }).join("");
        }
    }

    safeCreateIcons();
}

function switchBankSubTab(tabName) {
    const tabs = ['missing', 'topoint', 'unmatched', 'matched'];
    tabs.forEach(t => {
        const pane = document.getElementById('bank-pane-' + t);
        const btn = document.querySelector(`.bank-subtab-btn[data-banktab="${t}"]`);
        if (pane) pane.style.display = (t === tabName) ? 'block' : 'none';
        if (btn) {
            if (t === tabName) {
                btn.classList.add('active');
                btn.style.background = 'var(--primary)';
                btn.style.color = '#fff';
            } else {
                btn.classList.remove('active');
                btn.style.background = '';
                btn.style.color = '';
            }
        }
    });
    safeCreateIcons();
}

function quickCreateTransactionFromBank(index) {
    const op = BANK_RECON_STATE.missingInCompta[index];
    if (!op) return;

    openNewTransactionModal(op.type);

    document.getElementById("transaction-date").value = op.date;
    document.getElementById("transaction-prix").value = op.amount;
    document.getElementById("transaction-quantite").value = 1;
    document.getElementById("transaction-montant").value = op.amount;
    document.getElementById("transaction-desc").value = op.libelle;
    document.getElementById("transaction-paye").checked = true;
    if (document.getElementById("transaction-rapproche")) {
        document.getElementById("transaction-rapproche").checked = false;
    }

    // Detect payment method
    let moyen = "Virement";
    const lower = op.libelle.toLowerCase();
    if (op.chequeNum || lower.includes("chèque") || lower.includes("cheque")) {
        moyen = "Chèque";
    } else if (lower.includes("carte") || lower.includes(" cb") || lower.includes("facture cb") || lower.includes("retrait dab")) {
        moyen = "Carte Bancaire";
    } else if (lower.includes("virement") || lower.includes("vir ") || lower.includes("prélèvement") || lower.includes("prelevement")) {
        moyen = "Virement";
    }

    const moyenSelect = document.getElementById("transaction-moyen");
    if (moyenSelect) {
        moyenSelect.value = moyen;
        toggleChequeFields("transaction");
    }

    if (moyen === "Chèque") {
        const numChequeInput = document.getElementById("transaction-num-cheque");
        if (numChequeInput && op.chequeNum) {
            numChequeInput.value = op.chequeNum;
        }
        const encaisseCheckbox = document.getElementById("transaction-cheque-encaisse");
        if (encaisseCheckbox) {
            encaisseCheckbox.checked = true;
        }
    }

    if (document.getElementById("transaction-rapproche")) {
        document.getElementById("transaction-rapproche").checked = true;
    }

    const infoInput = document.getElementById("transaction-moyen-info");
    if (infoInput && !infoInput.value) {
        infoInput.value = op.libelle.slice(0, 80);
    }

    // Try intelligent category matching
    const catSelect = document.getElementById("transaction-categorie");
    if (catSelect && STATE.categories && STATE.categories.length > 0) {
        const availCats = STATE.categories.filter(c => c.type === op.type || c.type === "Générale");
        let matchedCat = null;
        if (lower.includes("frais") || lower.includes("cotisation carte") || lower.includes("commission") || lower.includes("agios")) {
            matchedCat = availCats.find(c => c.libelle.toLowerCase().includes("bancaire") || c.libelle.toLowerCase().includes("frais"));
        } else if (lower.includes("assurance") || lower.includes("groupama") || lower.includes("macif")) {
            matchedCat = availCats.find(c => c.libelle.toLowerCase().includes("assurance"));
        } else if (lower.includes("sacem")) {
            matchedCat = availCats.find(c => c.libelle.toLowerCase().includes("sacem"));
        } else if (lower.includes("edf") || lower.includes("electricite") || lower.includes("eau")) {
            matchedCat = availCats.find(c => c.libelle.toLowerCase().includes("fluide") || c.libelle.toLowerCase().includes("entretien"));
        } else if (lower.includes("subvention") || lower.includes("mairie")) {
            matchedCat = availCats.find(c => c.libelle.toLowerCase().includes("subvention"));
        } else if (lower.includes("cotisation") || lower.includes("adhesion")) {
            matchedCat = availCats.find(c => c.libelle.toLowerCase().includes("adhesion") || c.libelle.toLowerCase().includes("cotisation"));
        } else if (lower.includes("location") || lower.includes("salle")) {
            matchedCat = availCats.find(c => c.libelle.toLowerCase().includes("location"));
        }

        if (matchedCat) {
            catSelect.value = matchedCat.id;
        }
    }
}

function quickPointBankTransaction(txId, opDate) {
    let handled = false;
    const tx = (STATE.transactions || []).find(t => t.id === txId);
    if (tx) {
        tx.cheque_encaisse = true;
        tx.paye = true;
        tx.rapproche = true;
        tx.statut = "Rapproché";
        if (opDate) tx.date_encaissement = opDate;

        const linkedExp = (STATE.feteRuraleExpenses || []).find(e => e.transaction_id === txId || e.reserve_transaction_id === txId);
        if (linkedExp) {
            linkedExp.cheque_encaisse = true;
            linkedExp.paye = true;
            linkedExp.rapproche = true;
            linkedExp.statut = "Rapproché";
            if (isCloudDb()) saveFeteData("feteRuraleExpenses", linkedExp);
        }

        if (isCloudDb()) {
            db.collection("transactions").doc(txId).update({
                cheque_encaisse: true,
                paye: true,
                statut: "Rapproché",
                date_encaissement: tx.date_encaissement || null
            }).catch(err => console.error("Cloud update error:", err));
        }
        handled = true;
    }

    const exp = (STATE.feteRuraleExpenses || []).find(e => e.id === txId || e.id === "exp-" + txId);
    if (exp) {
        exp.cheque_encaisse = true;
        exp.paye = true;
        exp.rapproche = true;
        exp.statut = "Rapproché";
        if (opDate) exp.date_encaissement = opDate;

        if (exp.transaction_id) {
            const linkedTx = (STATE.transactions || []).find(t => t.id === exp.transaction_id);
            if (linkedTx) {
                linkedTx.cheque_encaisse = true;
                linkedTx.paye = true;
                linkedTx.rapproche = true;
                linkedTx.statut = "Rapproché";
                if (opDate) linkedTx.date_encaissement = opDate;
                if (isCloudDb()) {
                    db.collection("transactions").doc(linkedTx.id).update({
                        cheque_encaisse: true,
                        paye: true,
                        statut: "Rapproché",
                        date_encaissement: linkedTx.date_encaissement || null
                    }).catch(err => console.error("Cloud update error:", err));
                }
            }
        }
        if (isCloudDb()) saveFeteData("feteRuraleExpenses", exp);
        handled = true;
    }

    const part = (STATE.feteRuralePartners || []).find(p => p.id === txId);
    if (part) {
        part.cheque_encaisse = true;
        part.paye = true;
        part.rapproche = true;
        part.statut = "Rapproché";
        if (opDate) part.date_encaissement = opDate;
        if (isCloudDb()) saveFeteData("feteRuralePartners", part);
        handled = true;
    }

    if (!handled) return;

    saveState();
    if (BANK_RECON_STATE && BANK_RECON_STATE.active) {
        executeBankReconciliation();
        renderBankReconciliationView();
    }
    refreshAllViews();
}

function pointAllPendingBankTransactions() {
    const toPoint = BANK_RECON_STATE.matched.filter(m => m.status === "A_POINTER");
    if (toPoint.length === 0) {
        alert("Aucun chèque ou écriture en attente de pointage.");
        return;
    }

    if (!confirm(`Confirmer le pointage de ${toPoint.length} opération(s) comme encaissée(s) et réglée(s) ?`)) {
        return;
    }

    toPoint.forEach(item => {
        const tx = item.tx;
        const op = item.bankOp;
        const opDate = op && op.date ? op.date : formatDate(new Date());

        if (tx._origin === "feteExpense" || (STATE.feteRuraleExpenses || []).some(e => e.id === tx.id)) {
            const exp = (STATE.feteRuraleExpenses || []).find(e => e.id === tx.id || e.id === "exp-" + tx.id) || tx._rawExpense;
            if (exp) {
                exp.cheque_encaisse = true;
                exp.paye = true;
                exp.rapproche = true;
                exp.statut = "Rapproché";
                if (opDate) exp.date_encaissement = opDate;
                if (isCloudDb()) saveFeteData("feteRuraleExpenses", exp);
            }
        } else if (tx._origin === "fetePartner" || (STATE.feteRuralePartners || []).some(p => p.id === tx.id)) {
            const part = (STATE.feteRuralePartners || []).find(p => p.id === tx.id) || tx._rawPartner;
            if (part) {
                part.cheque_encaisse = true;
                part.paye = true;
                part.rapproche = true;
                part.statut = "Rapproché";
                if (opDate) part.date_encaissement = opDate;
                if (isCloudDb()) saveFeteData("feteRuralePartners", part);
            }
        } else {
            tx.cheque_encaisse = true;
            tx.paye = true;
            tx.rapproche = true;
            tx.statut = "Rapproché";
            if (opDate) tx.date_encaissement = opDate;

            const linkedExp = (STATE.feteRuraleExpenses || []).find(e => e.transaction_id === tx.id || e.reserve_transaction_id === tx.id);
            if (linkedExp) {
                linkedExp.cheque_encaisse = true;
                linkedExp.paye = true;
                linkedExp.rapproche = true;
                linkedExp.statut = "Rapproché";
                if (isCloudDb()) saveFeteData("feteRuraleExpenses", linkedExp);
            }

            if (isCloudDb()) {
                db.collection("transactions").doc(tx.id).update({
                    cheque_encaisse: true,
                    paye: true,
                    statut: "Rapproché",
                    date_encaissement: tx.date_encaissement || null
                }).catch(err => console.error("Cloud update error:", err));
            }
        }
    });

    saveState();
    if (BANK_RECON_STATE && BANK_RECON_STATE.active) {
        executeBankReconciliation();
        renderBankReconciliationView();
    }
    refreshAllViews();
}

function markComptaTransactionAsGood(txId) {
    let handled = false;
    const tx = (STATE.transactions || []).find(t => t.id === txId);
    if (tx) {
        tx.rapproche = true;
        tx.statut = "Rapproché";
        tx.paye = true;
        if (tx.moyen_payement === "Chèque") {
            tx.cheque_encaisse = true;
        }
        if (!tx.date_encaissement) {
            tx.date_encaissement = tx.date_transaction || tx.date || formatDate(new Date());
        }

        const linkedExp = (STATE.feteRuraleExpenses || []).find(e => e.transaction_id === txId || e.reserve_transaction_id === txId);
        if (linkedExp) {
            linkedExp.rapproche = true;
            linkedExp.statut = "Rapproché";
            linkedExp.paye = true;
            if (linkedExp.moyen_payement === "Chèque") linkedExp.cheque_encaisse = true;
            if (isCloudDb()) saveFeteData("feteRuraleExpenses", linkedExp);
        }

        if (isCloudDb()) {
            db.collection("transactions").doc(txId).update({
                paye: true,
                statut: "Rapproché",
                cheque_encaisse: tx.cheque_encaisse || false,
                date_encaissement: tx.date_encaissement || null
            }).catch(err => console.error("Cloud update error:", err));
        }
        handled = true;
    }

    const exp = (STATE.feteRuraleExpenses || []).find(e => e.id === txId || e.id === "exp-" + txId);
    if (exp) {
        exp.rapproche = true;
        exp.statut = "Rapproché";
        exp.paye = true;
        if (exp.moyen_payement === "Chèque") exp.cheque_encaisse = true;

        if (exp.transaction_id) {
            const linkedTx = (STATE.transactions || []).find(t => t.id === exp.transaction_id);
            if (linkedTx) {
                linkedTx.rapproche = true;
                linkedTx.statut = "Rapproché";
                linkedTx.paye = true;
                if (linkedTx.moyen_payement === "Chèque") linkedTx.cheque_encaisse = true;
                if (isCloudDb()) {
                    db.collection("transactions").doc(linkedTx.id).update({
                        paye: true,
                        statut: "Rapproché",
                        cheque_encaisse: linkedTx.cheque_encaisse || false
                    }).catch(err => console.error("Cloud update error:", err));
                }
            }
        }
        if (isCloudDb()) saveFeteData("feteRuraleExpenses", exp);
        handled = true;
    }

    const part = (STATE.feteRuralePartners || []).find(p => p.id === txId);
    if (part) {
        part.rapproche = true;
        part.statut = "Rapproché";
        part.paye = true;
        if (part.moyen_payement === "Chèque") part.cheque_encaisse = true;
        if (isCloudDb()) saveFeteData("feteRuralePartners", part);
        handled = true;
    }

    if (!handled) return;

    saveState();
    if (BANK_RECON_STATE && BANK_RECON_STATE.active) {
        executeBankReconciliation();
        renderBankReconciliationView();
    }
    refreshAllViews();
}

function markAllUnmatchedComptaAsGood() {
    const list = (BANK_RECON_STATE.unmatchedCompta || []).slice();
    if (list.length === 0) {
        alert("Aucune écriture comptable en attente à valider.");
        return;
    }

    if (!confirm(`Confirmer la validation de ${list.length} écriture(s) comme rapprochée(s) et réglée(s) ?`)) {
        return;
    }

    list.forEach(tx => {
        if (tx._origin === "feteExpense" || (STATE.feteRuraleExpenses || []).some(e => e.id === tx.id)) {
            const exp = (STATE.feteRuraleExpenses || []).find(e => e.id === tx.id || e.id === "exp-" + tx.id) || tx._rawExpense;
            if (exp) {
                exp.rapproche = true;
                exp.statut = "Rapproché";
                exp.paye = true;
                if (exp.moyen_payement === "Chèque") exp.cheque_encaisse = true;
                if (isCloudDb()) saveFeteData("feteRuraleExpenses", exp);
            }
        } else if (tx._origin === "fetePartner" || (STATE.feteRuralePartners || []).some(p => p.id === tx.id)) {
            const part = (STATE.feteRuralePartners || []).find(p => p.id === tx.id) || tx._rawPartner;
            if (part) {
                part.rapproche = true;
                part.statut = "Rapproché";
                part.paye = true;
                if (part.moyen_payement === "Chèque") part.cheque_encaisse = true;
                if (isCloudDb()) saveFeteData("feteRuralePartners", part);
            }
        } else {
            tx.rapproche = true;
            tx.statut = "Rapproché";
            tx.paye = true;
            if (tx.moyen_payement === "Chèque") {
                tx.cheque_encaisse = true;
            }
            if (!tx.date_encaissement) {
                tx.date_encaissement = tx.date_transaction || tx.date || formatDate(new Date());
            }

            const linkedExp = (STATE.feteRuraleExpenses || []).find(e => e.transaction_id === tx.id || e.reserve_transaction_id === tx.id);
            if (linkedExp) {
                linkedExp.rapproche = true;
                linkedExp.statut = "Rapproché";
                linkedExp.paye = true;
                if (linkedExp.moyen_payement === "Chèque") linkedExp.cheque_encaisse = true;
                if (isCloudDb()) saveFeteData("feteRuraleExpenses", linkedExp);
            }

            if (isCloudDb()) {
                db.collection("transactions").doc(tx.id).update({
                    paye: true,
                    statut: "Rapproché",
                    cheque_encaisse: tx.cheque_encaisse || false,
                    date_encaissement: tx.date_encaissement || null
                }).catch(err => console.error("Cloud update error:", err));
            }
        }
    });

    saveState();
    if (BANK_RECON_STATE && BANK_RECON_STATE.active) {
        executeBankReconciliation();
        renderBankReconciliationView();
    }
    refreshAllViews();
}

function toggleTransactionRapproche(txId, e) {
    if (e) e.stopPropagation();
    const tx = (STATE.transactions || []).find(t => t.id === txId);
    if (!tx) {
        // Might be a manifestation expense ID
        const exp = (STATE.feteRuraleExpenses || []).find(x => x.id === txId || x.id === "exp-" + txId);
        if (exp) {
            toggleFeteExpenseRapproche(exp.id, e);
            return;
        }
        return;
    }

    const isRap = isTransactionRapproche(tx);
    const newVal = !isRap;
    tx.rapproche = newVal;
    tx.statut = newVal ? "Rapproché" : (tx.paye ? "Payé" : "En attente");
    if (newVal) {
        tx.paye = true;
        if (tx.moyen_payement === "Chèque") tx.cheque_encaisse = true;
    }

    // Sync to linked manifestation expense if any
    const linkedExp = (STATE.feteRuraleExpenses || []).find(exp => exp.transaction_id === txId || exp.reserve_transaction_id === txId);
    if (linkedExp) {
        linkedExp.rapproche = newVal;
        linkedExp.statut = tx.statut;
        linkedExp.paye = tx.paye;
        if (newVal && linkedExp.moyen_payement === "Chèque") linkedExp.cheque_encaisse = true;
        if (isCloudDb()) {
            saveFeteData("feteRuraleExpenses", linkedExp);
        }
    }

    if (isCloudDb()) {
        db.collection("transactions").doc(txId).update({
            statut: tx.statut,
            paye: tx.paye,
            cheque_encaisse: tx.cheque_encaisse || false
        }).catch(err => console.error("Cloud update error:", err));
    }

    saveState();
    if (BANK_RECON_STATE && BANK_RECON_STATE.active) {
        executeBankReconciliation();
        renderBankReconciliationView();
    }
    refreshAllViews();
}

function refreshBankReconciliationIfActive() {
    if (BANK_RECON_STATE.active && BANK_RECON_STATE.rawOperations && BANK_RECON_STATE.rawOperations.length > 0) {
        executeBankReconciliation();
        renderBankReconciliationView();
    }
}

function resetBankReconciliation() {
    BANK_RECON_STATE.active = false;
    BANK_RECON_STATE.fileName = "";
    BANK_RECON_STATE.rawOperations = [];
    BANK_RECON_STATE.matched = [];
    BANK_RECON_STATE.missingInCompta = [];
    BANK_RECON_STATE.unmatchedCompta = [];

    const outContainer = document.getElementById("bank-reconcile-output");
    const topActions = document.getElementById("bank-reconcile-top-actions");
    if (outContainer) outContainer.style.display = "none";
    if (topActions) topActions.style.display = "none";

    const fileInput = document.getElementById("bank-csv-file-input");
    if (fileInput) fileInput.value = "";
}

function exportBankReconciliationReport() {
    if (!BANK_RECON_STATE.active) {
        alert("Aucun rapprochement bancaire n'est actuellement actif.");
        return;
    }

    const matchedOk = BANK_RECON_STATE.matched.filter(m => m.status === "OK");
    const toPoint = BANK_RECON_STATE.matched.filter(m => m.status === "A_POINTER");
    const missing = BANK_RECON_STATE.missingInCompta;
    const unmatched = BANK_RECON_STATE.unmatchedCompta;

    const now = new Date();
    const dateStr = formatDate(now);
    const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    let lines = [];
    lines.push("================================================================================");
    lines.push("     RAPPORT DE RAPPROCHEMENT BANCAIRE - FOYER RURAL D'ESNOMS AU VAL");
    lines.push("================================================================================");
    lines.push(`Date d'édition   : ${dateStr} à ${timeStr}`);
    lines.push(`Fichier analysé  : ${BANK_RECON_STATE.fileName}`);
    if (BANK_RECON_STATE.minDate && BANK_RECON_STATE.maxDate) {
        lines.push(`Période relevé   : Du ${formatBankDisplayDate(BANK_RECON_STATE.minDate)} au ${formatBankDisplayDate(BANK_RECON_STATE.maxDate)}`);
    }
    lines.push("");
    lines.push("--------------------------------------------------------------------------------");
    lines.push("1. SYNTHÈSE GLOBALE DU RAPPROCHEMENT");
    lines.push("--------------------------------------------------------------------------------");
    lines.push(`Total opérations relevé bancaire   : ${BANK_RECON_STATE.rawOperations.length}`);
    lines.push(`  - Total débits relevé            : -${BANK_RECON_STATE.totalDebit.toFixed(2)} €`);
    lines.push(`  - Total crédits relevé           : +${BANK_RECON_STATE.totalCredit.toFixed(2)} €`);
    lines.push(`Opérations rapprochées (OK)        : ${matchedOk.length}`);
    lines.push(`Opérations à pointer / chèques     : ${toPoint.length}`);
    lines.push(`Opérations bancaires non saisies   : ${missing.length} (Anomalies / Oublis)`);
    lines.push(`Écritures compta non débitées      : ${unmatched.length} (En attente en banque)`);
    lines.push("");

    if (missing.length > 0) {
        lines.push("--------------------------------------------------------------------------------");
        lines.push(`2. ANOMALIES : OPÉRATIONS BANCAIRES ABSENTES DE LA COMPTABILITÉ (${missing.length})`);
        lines.push("--------------------------------------------------------------------------------");
        lines.push("Date       | Type    | Montant     | Libellé bancaire");
        lines.push("-----------+---------+-------------+--------------------------------------------");
        missing.forEach(op => {
            const d = formatBankDisplayDate(op.date).padEnd(10, ' ');
            const t = op.type.padEnd(7, ' ');
            const a = (op.amount.toFixed(2) + " €").padStart(11, ' ');
            lines.push(`${d} | ${t} | ${a} | ${op.libelle}`);
        });
        lines.push("");
    }

    if (toPoint.length > 0) {
        lines.push("--------------------------------------------------------------------------------");
        lines.push(`3. CHÈQUES & ÉCRITURES TROUVÉES EN ATTENTE DE POINTAGE (${toPoint.length})`);
        lines.push("--------------------------------------------------------------------------------");
        lines.push("Date Bque  | Montant     | Libellé Banque              | Écriture Compta Liée");
        lines.push("-----------+-------------+-----------------------------+------------------------");
        toPoint.forEach(item => {
            const d = formatBankDisplayDate(item.bankOp.date).padEnd(10, ' ');
            const a = (item.bankOp.amount.toFixed(2) + " €").padStart(11, ' ');
            const b = item.bankOp.libelle.slice(0, 27).padEnd(27, ' ');
            const c = `${item.tx.description || 'Compta'} (Saisie: ${formatBankDisplayDate(item.tx.date_transaction || item.tx.date)})`;
            lines.push(`${d} | ${a} | ${b} | ${c}`);
        });
        lines.push("");
    }

    if (unmatched.length > 0) {
        lines.push("--------------------------------------------------------------------------------");
        lines.push(`4. ÉCRITURES COMPTABLES DE LA PÉRIODE NON PASSÉES EN BANQUE (${unmatched.length})`);
        lines.push("--------------------------------------------------------------------------------");
        lines.push("Date Cpta  | Type    | Montant     | Moyen       | Description");
        lines.push("-----------+---------+-------------+-------------+------------------------------");
        unmatched.forEach(tx => {
            const d = formatBankDisplayDate(tx.date_transaction || tx.date).padEnd(10, ' ');
            const t = (tx.type_flux || tx.type || "Dépense").padEnd(7, ' ');
            const a = (Number(tx.montant || tx.prix || 0).toFixed(2) + " €").padStart(11, ' ');
            const m = (tx.moyen_payement || "Chèque").padEnd(11, ' ');
            lines.push(`${d} | ${t} | ${a} | ${m} | ${tx.description || ''}`);
        });
        lines.push("");
    }

    lines.push("================================================================================");
    lines.push("Fin du rapport de rapprochement bancaire.");
    lines.push("================================================================================");

    const blob = new Blob([lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Rapport_Rapprochement_Bancaire_${dateStr.replace(/\//g, "-")}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// ============================================================================
// --- PWA FORCE PURGE & REFRESH HELPER ---
// ============================================================================
async function forceAppCachePurge() {
    if (confirm("Voulez-vous réinitialiser le cache de l'application et forcer le rechargement immédiat de la dernière version ?")) {
        try {
            if ('serviceWorker' in navigator) {
                const registrations = await navigator.serviceWorker.getRegistrations();
                for (const reg of registrations) {
                    await reg.unregister();
                }
            }
            if ('caches' in window) {
                const keys = await caches.keys();
                for (const key of keys) {
                    await caches.delete(key);
                }
            }
            const bustUrl = window.location.origin + window.location.pathname + '?v=' + Date.now();
            window.location.replace(bustUrl);
        } catch (e) {
            console.error("Purge cache error:", e);
            window.location.reload(true);
        }
    }
}

// ============================================================================
// --- MODULE FACTURES & HISTORIQUE (NUMÉROTATION AAMMJJHHMM) ---
// ============================================================================
let facturesSyncUnsub = null;
let currentFactureEditorLines = [];
let currentPreviewFactureId = null;

function escapeFactureHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatIsoDateShortFR(isoStr) {
    if (!isoStr) return "";
    const m = String(isoStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    return d.toLocaleDateString("fr-FR");
}

function formatIsoDateLongFR(isoStr) {
    if (!isoStr) return formatDateFrench(new Date());
    const d = /^\d{4}-\d{2}-\d{2}$/.test(String(isoStr))
        ? new Date(isoStr + "T12:00:00")
        : new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    return formatDateFrench(d);
}

/**
 * Génère un numéro de facture unique au format strict "AAMMJJHHMM".
 * Si une facture porte déjà le même horodatage à la minute, incrémente de +1 minute jusqu'à unicité.
 */
function generateFactureNumber(baseDate = new Date(), excludeId = null) {
    const existingNums = new Set(
        (STATE.factures || [])
            .filter(f => !excludeId || f.id !== excludeId)
            .map(f => String(f.numero || "").trim())
    );
    const d = new Date(baseDate.getTime());
    for (let attempt = 0; attempt < 1440; attempt++) {
        const aa = String(d.getFullYear()).slice(-2);
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const jj = String(d.getDate()).padStart(2, "0");
        const hh = String(d.getHours()).padStart(2, "0");
        const min = String(d.getMinutes()).padStart(2, "0");
        const candidate = `${aa}${mm}${jj}${hh}${min}`;
        if (!existingNums.has(candidate)) {
            return candidate;
        }
        d.setMinutes(d.getMinutes() + 1);
    }
    const now = new Date();
    return (
        String(now.getFullYear()).slice(-2) +
        String(now.getMonth() + 1).padStart(2, "0") +
        String(now.getDate()).padStart(2, "0") +
        String(now.getHours()).padStart(2, "0") +
        String(now.getMinutes()).padStart(2, "0")
    );
}

function decodeFactureNumberHint(numero) {
    const clean = String(numero || "").trim();
    const m = clean.match(/^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
    if (!m) return "Format recommandé : AAMMJJHHMM (10 chiffres)";
    return `Horodatage : ${m[3]}/${m[2]}/20${m[1]} à ${m[4]}h${m[5]}`;
}

function updateFactureNumberHint() {
    const numEl = document.getElementById("facture-numero");
    const hintEl = document.getElementById("facture-num-hint");
    if (!numEl || !hintEl) return;
    hintEl.textContent = decodeFactureNumberHint(numEl.value);
}

function refreshFactureNumberInput() {
    const numEl = document.getElementById("facture-numero");
    const editId = document.getElementById("facture-edit-id")?.value || null;
    if (!numEl) return;
    numEl.value = generateFactureNumber(new Date(), editId);
    updateFactureNumberHint();
}

function normalizeFactureRecord(raw) {
    if (!raw || typeof raw !== "object") return null;
    const lignes = Array.isArray(raw.lignes)
        ? raw.lignes.map(l => {
            const q = Number(l.quantite);
            const qty = isNaN(q) ? 1 : q;
            const pu = Number(l.prix_unitaire) || 0;
            const total = Math.round(qty * pu * 100) / 100;
            return {
                description: String(l.description || ""),
                quantite: qty,
                prix_unitaire: pu,
                total,
                source_type: l.source_type || "libre",
                source_id: l.source_id || ""
            };
        })
        : [];
    const totalCalc = Math.round(lignes.reduce((acc, l) => acc + (Number(l.total) || 0), 0) * 100) / 100;
    return {
        id: raw.id || ("fac-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6)),
        numero: String(raw.numero || generateFactureNumber()),
        date_emission: raw.date_emission || formatDate(new Date()),
        exercice: raw.exercice || STATE.currentPeriod || String(new Date().getFullYear()),
        titre_document: raw.titre_document || "FACTURE",
        statut: raw.statut || "En attente",
        moyen_payement: raw.moyen_payement || "Virement",
        destinataire_type: raw.destinataire_type || "libre",
        destinataire_ref_id: raw.destinataire_ref_id || "",
        destinataire_nom: String(raw.destinataire_nom || ""),
        destinataire_contact: String(raw.destinataire_contact || ""),
        destinataire_email: String(raw.destinataire_email || ""),
        destinataire_phone: String(raw.destinataire_phone || ""),
        destinataire_adresse: String(raw.destinataire_adresse || ""),
        destinataire_siret: String(raw.destinataire_siret || ""),
        lignes,
        montant_total: lignes.length > 0 ? totalCalc : (Number(raw.montant_total) || 0),
        commentaire: String(raw.commentaire || ""),
        created_at: raw.created_at || new Date().toISOString(),
        updated_at: raw.updated_at || new Date().toISOString()
    };
}

function startFacturesSync() {
    if (typeof facturesSyncUnsub === "function") {
        facturesSyncUnsub();
        facturesSyncUnsub = null;
    }
    if (!db || !isCloudDb()) {
        try {
            const cached = localStorage.getItem("foyer_factures_cache");
            if (cached && (!Array.isArray(STATE.factures) || STATE.factures.length === 0)) {
                const parsed = JSON.parse(cached);
                if (Array.isArray(parsed)) {
                    STATE.factures = parsed.map(normalizeFactureRecord).filter(Boolean);
                }
            }
        } catch (e) {}
        return;
    }

    facturesSyncUnsub = db.collection("settings").doc("factures").onSnapshot(doc => {
        const docData = doc && doc.exists ? doc.data() : null;
        const rawItems = Array.isArray(docData?.items) ? docData.items : [];
        STATE.factures = rawItems.map(normalizeFactureRecord).filter(Boolean);
        try {
            localStorage.setItem("foyer_factures_cache", JSON.stringify(STATE.factures));
        } catch (e) {}
        debouncedRefreshAllViews();
    }, err => {
        console.warn("Factures cloud sync warning:", err);
    });
    activeCloudListeners.push(facturesSyncUnsub);
}

async function syncFacturesFromSupabaseOnce() {
    if (!db || !isCloudDb()) return;
    try {
        const doc = await db.collection("settings").doc("factures").get();
        const rawItems = (doc && doc.exists && Array.isArray(doc.data()?.items)) ? doc.data().items : [];
        STATE.factures = rawItems.map(normalizeFactureRecord).filter(Boolean);
        localStorage.setItem("foyer_factures_cache", JSON.stringify(STATE.factures));
    } catch (err) {
        console.warn("syncFacturesFromSupabaseOnce warning:", err);
    }
}

async function persistFacturesList(nextList) {
    const cleaned = (Array.isArray(nextList) ? nextList : []).map(normalizeFactureRecord).filter(Boolean);
    STATE.factures = cleaned;
    try {
        localStorage.setItem("foyer_factures_cache", JSON.stringify(cleaned));
    } catch (e) {}

    if (isCloudDb() && db) {
        await db.collection("settings").doc("factures").set({ items: cleaned });
    } else {
        saveState();
    }
}

function getFactureDestTypeBadgeHtml(type) {
    if (type === "association") {
        return `<span class="facture-source-badge is-assoc">Association</span>`;
    }
    if (type === "salle") {
        return `<span class="facture-source-badge is-salle">Salle des Fêtes</span>`;
    }
    return `<span class="facture-source-badge is-libre">Libre</span>`;
}

function getFactureStatutBadgeClass(statut) {
    if (statut === "Payée") return "badge-success";
    if (statut === "Annulée") return "badge-danger";
    return "badge-warning";
}

function renderFacturesTab() {
    const allFactures = (STATE.factures || []).map(normalizeFactureRecord).filter(Boolean);

    // KPIs globaux
    const activeFactures = allFactures.filter(f => f.statut !== "Annulée");
    const totalAmount = activeFactures.reduce((sum, f) => sum + (Number(f.montant_total) || 0), 0);
    const paidAmount = activeFactures.filter(f => f.statut === "Payée").reduce((sum, f) => sum + (Number(f.montant_total) || 0), 0);
    const pendingAmount = activeFactures.filter(f => f.statut !== "Payée").reduce((sum, f) => sum + (Number(f.montant_total) || 0), 0);

    const kpiCount = document.getElementById("factures-kpi-count");
    const kpiTotal = document.getElementById("factures-kpi-total");
    const kpiPaid = document.getElementById("factures-kpi-paid");
    const kpiPending = document.getElementById("factures-kpi-pending");

    if (kpiCount) kpiCount.textContent = String(allFactures.length);
    if (kpiTotal) kpiTotal.textContent = totalAmount.toFixed(2) + " €";
    if (kpiPaid) kpiPaid.textContent = paidAmount.toFixed(2) + " €";
    if (kpiPending) kpiPending.textContent = pendingAmount.toFixed(2) + " €";

    const tbody = document.getElementById("factures-table-body");
    if (!tbody) return;

    const search = (document.getElementById("search-factures")?.value || "").trim().toLowerCase();
    const statutFilter = document.getElementById("filter-factures-statut")?.value || "";
    const typeFilter = document.getElementById("filter-factures-type")?.value || "";

    const filtered = allFactures.filter(f => {
        if (statutFilter && f.statut !== statutFilter) return false;
        if (typeFilter && f.destinataire_type !== typeFilter) return false;
        if (search) {
            const linesTxt = (f.lignes || []).map(l => l.description || "").join(" ");
            const haystack = [
                f.numero,
                f.destinataire_nom,
                f.destinataire_contact,
                f.destinataire_email,
                f.commentaire,
                linesTxt
            ].join(" ").toLowerCase();
            if (!haystack.includes(search)) return false;
        }
        return true;
    });

    // Tri du plus récent au plus ancien (par numéro AAMMJJHHMM puis date)
    filtered.sort((a, b) => {
        const numCmp = String(b.numero || "").localeCompare(String(a.numero || ""));
        if (numCmp !== 0) return numCmp;
        return String(b.created_at || "").localeCompare(String(a.created_at || ""));
    });

    const countEl = document.getElementById("factures-filtered-count");
    if (countEl) {
        countEl.textContent = `${filtered.length} facture${filtered.length > 1 ? "s" : ""}`;
    }

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; color: var(--text-muted); padding: 36px 16px;">
                    ${allFactures.length === 0
                        ? "Aucune facture enregistrée pour le moment. Cliquez sur <strong>Nouvelle Facture</strong> pour créer votre première facture."
                        : "Aucune facture ne correspond aux critères de recherche."}
                </td>
            </tr>
        `;
        return;
    }

    const canWrite = hasWritePermission("factures");
    let rowsHtml = "";

    filtered.forEach(f => {
        const hint = decodeFactureNumberHint(f.numero);
        const lines = f.lignes || [];
        let summaryLines = "";
        if (lines.length === 0) {
            summaryLines = `<span style="color: var(--text-muted); font-style: italic;">Aucune ligne</span>`;
        } else {
            const previewItems = lines.slice(0, 2).map(l => {
                const qtyPrefix = l.quantite !== 1 ? `${l.quantite} × ` : "";
                return `<div style="font-size: 0.82rem; color: var(--text-main); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 280px;">• ${escapeFactureHtml(qtyPrefix + l.description)}</div>`;
            }).join("");
            const extra = lines.length > 2
                ? `<div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 2px;">+ ${lines.length - 2} autre${lines.length - 2 > 1 ? "s" : ""} ligne${lines.length - 2 > 1 ? "s" : ""}</div>`
                : "";
            summaryLines = previewItems + extra;
        }

        const badgeCls = getFactureStatutBadgeClass(f.statut);
        const statusCellHtml = canWrite
            ? `<button type="button" class="facture-status-btn" onclick="toggleFactureStatutQuick('${escapeFactureHtml(f.id)}')" title="Cliquer pour basculer Payée / En attente"><span class="badge ${badgeCls}">${escapeFactureHtml(f.statut)}</span></button>`
            : `<span class="badge ${badgeCls}">${escapeFactureHtml(f.statut)}</span>`;

        const contactSub = [f.destinataire_contact, f.destinataire_email, f.destinataire_phone].filter(Boolean).slice(0, 2).join(" • ");

        rowsHtml += `
            <tr>
                <td>
                    <span class="facture-num-pill" title="${escapeFactureHtml(hint)}">${escapeFactureHtml(f.numero)}</span>
                </td>
                <td style="white-space: nowrap; font-size: 0.85rem;">${escapeFactureHtml(formatIsoDateShortFR(f.date_emission))}</td>
                <td>
                    <div style="font-weight: 600; color: var(--text-main);">
                        ${escapeFactureHtml(f.destinataire_nom || "—")}
                        ${getFactureDestTypeBadgeHtml(f.destinataire_type)}
                    </div>
                    ${contactSub ? `<div style="font-size: 0.76rem; color: var(--text-muted); margin-top: 2px;">${escapeFactureHtml(contactSub)}</div>` : ""}
                </td>
                <td>${summaryLines}</td>
                <td style="text-align: right; font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; color: ${f.statut === "Annulée" ? "var(--text-muted)" : "var(--text-main)"}; ${f.statut === "Annulée" ? "text-decoration: line-through;" : ""}">
                    ${Number(f.montant_total || 0).toFixed(2)} €
                </td>
                <td>${statusCellHtml}</td>
                <td>
                    <div style="display: flex; gap: 6px; flex-wrap: nowrap;">
                        <button type="button" class="btn btn-secondary btn-icon-only btn-sm" onclick="showFacturePreview('${escapeFactureHtml(f.id)}')" title="Voir / Imprimer / PDF" style="color: var(--primary);">
                            <i data-lucide="file-text" style="width: 15px; height: 15px;"></i>
                        </button>
                        ${canWrite ? `
                        <button type="button" class="btn btn-secondary btn-icon-only btn-sm" onclick="openFactureModal('${escapeFactureHtml(f.id)}')" title="Modifier la facture">
                            <i data-lucide="edit-3" style="width: 15px; height: 15px;"></i>
                        </button>
                        <button type="button" class="btn btn-secondary btn-icon-only btn-sm" onclick="duplicateFacture('${escapeFactureHtml(f.id)}')" title="Dupliquer avec un nouveau numéro">
                            <i data-lucide="copy" style="width: 15px; height: 15px;"></i>
                        </button>
                        <button type="button" class="btn btn-secondary btn-icon-only btn-sm" onclick="deleteFacture('${escapeFactureHtml(f.id)}')" title="Supprimer la facture" style="color: var(--danger);">
                            <i data-lucide="trash-2" style="width: 15px; height: 15px;"></i>
                        </button>
                        ` : ""}
                    </div>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = rowsHtml;
    safeCreateIcons();
}

function populateFactureEditorPickers() {
    // 1. Associations partenaires
    const assocSel = document.getElementById("facture-pick-assoc");
    if (assocSel) {
        const assocs = [...(STATE.partnerAssociations || [])].sort((a, b) =>
            String(a.nom || "").localeCompare(String(b.nom || ""), "fr")
        );
        let html = `<option value="">— Choisir une association partenaire (${assocs.length}) —</option>`;
        assocs.forEach(a => {
            const extra = a.contact ? ` (${a.contact})` : "";
            html += `<option value="${escapeFactureHtml(a.id)}">${escapeFactureHtml((a.nom || "Sans nom") + extra)}</option>`;
        });
        assocSel.innerHTML = html;
    }

    // 2. Réservations Salle des Fêtes (pour destinataire ET pour ajout rapide de ligne)
    const salles = [...(STATE.salleReservations || [])].sort((a, b) =>
        String(b.date_debut || "").localeCompare(String(a.date_debut || ""))
    );

    const salleDestSel = document.getElementById("facture-pick-salle-dest");
    if (salleDestSel) {
        let html = `<option value="">— Choisir un locataire de la salle (${salles.length}) —</option>`;
        salles.forEach(r => {
            const dStr = formatIsoDateShortFR(r.date_debut);
            const who = (r.locataire || "").trim() || (r.titre || "Locataire");
            const obj = r.titre && r.locataire && r.titre !== r.locataire ? ` — ${r.titre}` : "";
            const cancelTag = r.statut === "Annulée" ? " [Annulée]" : "";
            html += `<option value="${escapeFactureHtml(r.id)}">${escapeFactureHtml(`${dStr} • ${who}${obj}${cancelTag}`)}</option>`;
        });
        salleDestSel.innerHTML = html;
    }

    const salleLineSel = document.getElementById("facture-quick-salle");
    if (salleLineSel) {
        let html = `<option value="">— Sélectionner une réservation (${salles.length}) —</option>`;
        salles.forEach(r => {
            const dStr = formatIsoDateShortFR(r.date_debut);
            const who = (r.locataire || "").trim() || "Locataire";
            const tarif = Number(r.tarif) || 0;
            const chauf = typeof getReservationChauffageAmount === "function" ? getReservationChauffageAmount(r) : (Number(r.chauffage) || 0);
            const total = Math.round((tarif + chauf) * 100) / 100;
            const priceTag = total > 0 ? ` — ${total.toFixed(2)} €` : "";
            const cancelTag = r.statut === "Annulée" ? " [Annulée]" : "";
            html += `<option value="${escapeFactureHtml(r.id)}">${escapeFactureHtml(`${dStr} • ${who} (${r.titre || "Location"})${priceTag}${cancelTag}`)}</option>`;
        });
        salleLineSel.innerHTML = html;
    }

    // 3. Boissons de la réserve
    const boissonSel = document.getElementById("facture-quick-boisson");
    if (boissonSel) {
        const prods = [...(STATE.produits || [])].sort((a, b) =>
            String(a.nom_boisson || "").localeCompare(String(b.nom_boisson || ""), "fr")
        );
        let html = `<option value="">— Sélectionner une boisson (${prods.length}) —</option>`;
        prods.forEach(p => {
            const unitExtra = [p.contenance, p.unite].filter(Boolean).join(" ");
            const nameFull = unitExtra ? `${p.nom_boisson} (${unitExtra})` : (p.nom_boisson || "Boisson");
            const prix = Number(p.prix || 0).toFixed(2);
            const stock = Number(p.quantite_stock ?? 0);
            html += `<option value="${escapeFactureHtml(p.id)}">${escapeFactureHtml(`${nameFull} — ${prix} € (Stock: ${stock})`)}</option>`;
        });
        boissonSel.innerHTML = html;
    }
}

function showFactureAutoDestBanner(message) {
    const banner = document.getElementById("facture-auto-dest-banner");
    const textEl = document.getElementById("facture-auto-dest-text");
    if (!banner || !textEl) return;
    if (!message) {
        banner.style.display = "none";
        textEl.textContent = "";
        return;
    }
    textEl.textContent = message;
    banner.style.display = "flex";
    safeCreateIcons();
}

function openFactureModal(factureId = null) {
    if (!hasWritePermission("factures")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }

    populateFactureEditorPickers();
    showFactureAutoDestBanner("");

    const existing = factureId ? (STATE.factures || []).find(f => f.id === factureId) : null;
    const titleEl = document.getElementById("modal-facture-editor-title");
    if (titleEl) {
        titleEl.textContent = existing ? `Modifier la Facture N° ${existing.numero}` : "Nouvelle Facture";
    }

    document.getElementById("facture-edit-id").value = existing ? existing.id : "";
    document.getElementById("facture-numero").value = existing ? existing.numero : generateFactureNumber();
    document.getElementById("facture-date").value = existing ? (existing.date_emission || formatDate(new Date())) : formatDate(new Date());
    document.getElementById("facture-statut").value = existing ? (existing.statut || "En attente") : "En attente";
    document.getElementById("facture-moyen-payement").value = existing ? (existing.moyen_payement || "Virement") : "Virement";

    document.getElementById("facture-dest-type").value = existing ? (existing.destinataire_type || "libre") : "libre";
    document.getElementById("facture-dest-ref-id").value = existing ? (existing.destinataire_ref_id || "") : "";
    document.getElementById("facture-dest-nom").value = existing ? (existing.destinataire_nom || "") : "";
    document.getElementById("facture-dest-contact").value = existing ? (existing.destinataire_contact || "") : "";
    document.getElementById("facture-dest-email").value = existing ? (existing.destinataire_email || "") : "";
    document.getElementById("facture-dest-phone").value = existing ? (existing.destinataire_phone || "") : "";
    document.getElementById("facture-dest-adresse").value = existing ? (existing.destinataire_adresse || "") : "";
    document.getElementById("facture-dest-siret").value = existing ? (existing.destinataire_siret || "") : "";
    document.getElementById("facture-commentaire").value = existing ? (existing.commentaire || "") : "";

    const assocSel = document.getElementById("facture-pick-assoc");
    const salleDestSel = document.getElementById("facture-pick-salle-dest");
    if (assocSel) assocSel.value = (existing && existing.destinataire_type === "association") ? (existing.destinataire_ref_id || "") : "";
    if (salleDestSel) salleDestSel.value = (existing && existing.destinataire_type === "salle") ? (existing.destinataire_ref_id || "") : "";

    const qtyEl = document.getElementById("facture-quick-boisson-qty");
    if (qtyEl) qtyEl.value = 1;

    if (existing && Array.isArray(existing.lignes) && existing.lignes.length > 0) {
        currentFactureEditorLines = existing.lignes.map(l => ({
            description: l.description || "",
            quantite: Number(l.quantite) || 1,
            prix_unitaire: Number(l.prix_unitaire) || 0,
            source_type: l.source_type || "libre",
            source_id: l.source_id || ""
        }));
    } else {
        currentFactureEditorLines = [
            { description: "", quantite: 1, prix_unitaire: 0, source_type: "libre", source_id: "" }
        ];
    }

    updateFactureNumberHint();
    renderFactureEditorLines();
    openModal("modal-facture-editor");
    safeCreateIcons();
}

function onFacturePickAssociation(assocId) {
    if (!assocId) return;
    const assoc = (STATE.partnerAssociations || []).find(a => a.id === assocId);
    if (!assoc) return;

    const salleDestSel = document.getElementById("facture-pick-salle-dest");
    if (salleDestSel) salleDestSel.value = "";

    document.getElementById("facture-dest-type").value = "association";
    document.getElementById("facture-dest-ref-id").value = assoc.id;
    document.getElementById("facture-dest-nom").value = assoc.nom || "";
    document.getElementById("facture-dest-contact").value = assoc.contact || "";
    document.getElementById("facture-dest-email").value = assoc.email || "";
    document.getElementById("facture-dest-phone").value = assoc.phone || "";
    document.getElementById("facture-dest-adresse").value = assoc.adresse || "";
    document.getElementById("facture-dest-siret").value = assoc.siret || "";

    showFactureAutoDestBanner(`Destinataire rempli depuis les associations partenaires : ${assoc.nom}`);
}

function applySalleDestinataireToFactureForm(res, fromLineAddition = false) {
    if (!res) return;

    const assocSel = document.getElementById("facture-pick-assoc");
    if (assocSel) assocSel.value = "";
    const salleDestSel = document.getElementById("facture-pick-salle-dest");
    if (salleDestSel) salleDestSel.value = res.id;

    const nomLocataire = (res.locataire || "").trim() || (res.titre || "").trim();

    // Si le nom du locataire correspond à une association partenaire enregistrée, enrichir les coordonnées
    const matchedAssoc = nomLocataire
        ? (STATE.partnerAssociations || []).find(a =>
            (a.nom || "").trim().toLowerCase() === nomLocataire.toLowerCase()
        )
        : null;

    document.getElementById("facture-dest-type").value = "salle";
    document.getElementById("facture-dest-ref-id").value = res.id;
    document.getElementById("facture-dest-nom").value = nomLocataire;
    document.getElementById("facture-dest-contact").value = matchedAssoc?.contact || "";
    document.getElementById("facture-dest-email").value = (res.email || "").trim() || matchedAssoc?.email || "";
    document.getElementById("facture-dest-phone").value = (res.telephone || "").trim() || matchedAssoc?.phone || "";
    document.getElementById("facture-dest-adresse").value = matchedAssoc?.adresse || "";
    document.getElementById("facture-dest-siret").value = matchedAssoc?.siret || "";

    const msg = fromLineAddition
        ? `Destinataire mis à jour automatiquement depuis la réservation de la salle : ${nomLocataire}`
        : `Destinataire rempli depuis la réservation de la salle : ${nomLocataire}`;
    showFactureAutoDestBanner(msg);
}

function onFacturePickSalleDest(salleId) {
    if (!salleId) return;
    const res = (STATE.salleReservations || []).find(r => r.id === salleId);
    if (!res) return;
    applySalleDestinataireToFactureForm(res, false);
}

function isSinglePristineBlankLine() {
    if (currentFactureEditorLines.length !== 1) return false;
    const l = currentFactureEditorLines[0];
    return !String(l.description || "").trim() && (Number(l.prix_unitaire) || 0) === 0;
}

function addFreeLineToFacture() {
    currentFactureEditorLines.push({
        description: "",
        quantite: 1,
        prix_unitaire: 0,
        source_type: "libre",
        source_id: ""
    });
    renderFactureEditorLines();
}

function addBoissonLineToFacture() {
    const sel = document.getElementById("facture-quick-boisson");
    const qtyEl = document.getElementById("facture-quick-boisson-qty");
    const prodId = sel ? sel.value : "";
    if (!prodId) {
        alert("Veuillez sélectionner une boisson dans la réserve.");
        return;
    }
    const prod = (STATE.produits || []).find(p => p.id === prodId);
    if (!prod) return;

    const qty = Math.max(0.01, Number(qtyEl?.value) || 1);
    const unitExtra = [prod.contenance, prod.unite].filter(Boolean).join(" ");
    const desc = unitExtra ? `${prod.nom_boisson} (${unitExtra})` : (prod.nom_boisson || "Boisson");

    if (isSinglePristineBlankLine()) {
        currentFactureEditorLines = [];
    }

    currentFactureEditorLines.push({
        description: desc,
        quantite: qty,
        prix_unitaire: Number(prod.prix) || 0,
        source_type: "boisson",
        source_id: prod.id
    });

    if (sel) sel.value = "";
    if (qtyEl) qtyEl.value = 1;
    renderFactureEditorLines();
}

function addSalleLineToFacture() {
    const sel = document.getElementById("facture-quick-salle");
    const salleId = sel ? sel.value : "";
    if (!salleId) {
        alert("Veuillez sélectionner une réservation de la Salle des Fêtes.");
        return;
    }
    const res = (STATE.salleReservations || []).find(r => r.id === salleId);
    if (!res) return;

    const dStart = formatIsoDateShortFR(res.date_debut);
    const dEnd = res.date_fin && res.date_fin !== res.date_debut ? ` au ${formatIsoDateShortFR(res.date_fin)}` : "";
    const dateRange = dEnd ? `du ${dStart}${dEnd}` : `le ${dStart}`;
    const titre = (res.titre || "Location Salle des Fêtes").trim();
    const tarif = Math.max(0, Number(res.tarif) || 0);
    const chauffage = typeof getReservationChauffageAmount === "function"
        ? Math.max(0, getReservationChauffageAmount(res))
        : Math.max(0, Number(res.chauffage) || 0);

    if (isSinglePristineBlankLine()) {
        currentFactureEditorLines = [];
    }

    currentFactureEditorLines.push({
        description: `Location Salle des Fêtes — ${titre} (${dateRange})`,
        quantite: 1,
        prix_unitaire: tarif,
        source_type: "salle",
        source_id: res.id
    });

    if (chauffage > 0) {
        currentFactureEditorLines.push({
            description: `Chauffage Salle des Fêtes — ${titre} (${dateRange})`,
            quantite: 1,
            prix_unitaire: chauffage,
            source_type: "salle",
            source_id: res.id
        });
    }

    // Remplissage automatique du destinataire en fonction du nom de la réservation !
    applySalleDestinataireToFactureForm(res, true);

    if (res.moyen_payement) {
        const mpEl = document.getElementById("facture-moyen-payement");
        if (mpEl && ["Virement", "Chèque", "Espèces", "Carte Bancaire"].includes(res.moyen_payement)) {
            mpEl.value = res.moyen_payement;
        }
    }

    if (sel) sel.value = "";
    renderFactureEditorLines();
}

function updateFactureLineField(idx, field, rawVal) {
    if (!currentFactureEditorLines[idx]) return;
    if (field === "description") {
        currentFactureEditorLines[idx].description = rawVal;
    } else if (field === "quantite") {
        currentFactureEditorLines[idx].quantite = Math.max(0, Number(rawVal) || 0);
    } else if (field === "prix_unitaire") {
        currentFactureEditorLines[idx].prix_unitaire = Math.max(0, Number(rawVal) || 0);
    }

    const line = currentFactureEditorLines[idx];
    const lineTotal = Math.round((Number(line.quantite) || 0) * (Number(line.prix_unitaire) || 0) * 100) / 100;
    const totalCell = document.getElementById(`facture-line-total-${idx}`);
    if (totalCell) totalCell.textContent = lineTotal.toFixed(2) + " €";

    recalcFactureEditorTotal();
}

function removeFactureLine(idx) {
    currentFactureEditorLines.splice(idx, 1);
    if (currentFactureEditorLines.length === 0) {
        currentFactureEditorLines.push({
            description: "",
            quantite: 1,
            prix_unitaire: 0,
            source_type: "libre",
            source_id: ""
        });
    }
    renderFactureEditorLines();
}

function recalcFactureEditorTotal() {
    const total = currentFactureEditorLines.reduce((sum, l) => {
        return sum + Math.round((Number(l.quantite) || 0) * (Number(l.prix_unitaire) || 0) * 100) / 100;
    }, 0);
    const totalEl = document.getElementById("facture-editor-total-display");
    if (totalEl) totalEl.textContent = total.toFixed(2) + " €";
    return Math.round(total * 100) / 100;
}

function renderFactureEditorLines() {
    const tbody = document.getElementById("facture-editor-lines-body");
    if (!tbody) return;

    let html = "";
    currentFactureEditorLines.forEach((l, idx) => {
        const qty = Number(l.quantite) || 0;
        const pu = Number(l.prix_unitaire) || 0;
        const lineTotal = Math.round(qty * pu * 100) / 100;
        let srcTag = "";
        if (l.source_type === "boisson") {
            srcTag = `<span class="facture-source-badge is-boisson" style="margin: 0 0 4px 0;">Boisson réserve</span>`;
        } else if (l.source_type === "salle") {
            srcTag = `<span class="facture-source-badge is-salle" style="margin: 0 0 4px 0;">Salle des Fêtes</span>`;
        }

        html += `
            <tr>
                <td>
                    ${srcTag}
                    <input type="text" value="${escapeFactureHtml(l.description)}" placeholder="Ex: Location salle, boissons, prestation..." oninput="updateFactureLineField(${idx}, 'description', this.value)">
                </td>
                <td>
                    <input type="number" value="${qty}" min="0" step="any" style="text-align: center;" oninput="updateFactureLineField(${idx}, 'quantite', this.value)">
                </td>
                <td>
                    <input type="number" value="${pu}" min="0" step="0.01" style="text-align: right;" oninput="updateFactureLineField(${idx}, 'prix_unitaire', this.value)">
                </td>
                <td id="facture-line-total-${idx}" style="text-align: right; font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums;">
                    ${lineTotal.toFixed(2)} €
                </td>
                <td style="text-align: center;">
                    <button type="button" class="btn btn-secondary btn-icon-only btn-sm" onclick="removeFactureLine(${idx})" title="Supprimer cette ligne" style="color: var(--danger);">
                        <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    recalcFactureEditorTotal();
    safeCreateIcons();
}

async function saveFacture(e, openPreviewAfter = false) {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    if (!hasWritePermission("factures")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }

    const editId = document.getElementById("facture-edit-id").value.trim();
    const numero = document.getElementById("facture-numero").value.trim() || generateFactureNumber(new Date(), editId || null);
    const dateEmission = document.getElementById("facture-date").value || formatDate(new Date());
    const destNom = document.getElementById("facture-dest-nom").value.trim();

    if (!destNom) {
        alert("Veuillez renseigner le nom du destinataire.");
        document.getElementById("facture-dest-nom")?.focus();
        return;
    }

    // Vérification d'unicité du numéro
    const duplicateNum = (STATE.factures || []).find(f => String(f.numero || "").trim() === numero && f.id !== editId);
    if (duplicateNum) {
        alert(`Le numéro de facture "${numero}" existe déjà. Cliquez sur le bouton d'actualisation à côté du numéro pour obtenir un nouveau numéro unique AAMMJJHHMM.`);
        return;
    }

    const validLines = currentFactureEditorLines
        .map(l => {
            const desc = String(l.description || "").trim();
            const qty = Math.max(0, Number(l.quantite) || 0);
            const pu = Math.max(0, Number(l.prix_unitaire) || 0);
            const total = Math.round(qty * pu * 100) / 100;
            return {
                description: desc,
                quantite: qty,
                prix_unitaire: pu,
                total,
                source_type: l.source_type || "libre",
                source_id: l.source_id || ""
            };
        })
        .filter(l => l.description.length > 0 || l.total > 0);

    if (validLines.length === 0) {
        alert("Veuillez ajouter au moins une ligne à facturer.");
        return;
    }

    const montantTotal = Math.round(validLines.reduce((acc, l) => acc + l.total, 0) * 100) / 100;
    const existing = editId ? (STATE.factures || []).find(f => f.id === editId) : null;
    const id = editId || (`fac-${numero}-${Math.random().toString(36).slice(2, 6)}`);

    const record = normalizeFactureRecord({
        id,
        numero,
        date_emission: dateEmission,
        exercice: existing?.exercice || STATE.currentPeriod || String(new Date().getFullYear()),
        titre_document: existing?.titre_document || "FACTURE",
        statut: document.getElementById("facture-statut").value || "En attente",
        moyen_payement: document.getElementById("facture-moyen-payement").value || "Virement",
        destinataire_type: document.getElementById("facture-dest-type").value || "libre",
        destinataire_ref_id: document.getElementById("facture-dest-ref-id").value || "",
        destinataire_nom: destNom,
        destinataire_contact: document.getElementById("facture-dest-contact").value.trim(),
        destinataire_email: document.getElementById("facture-dest-email").value.trim(),
        destinataire_phone: document.getElementById("facture-dest-phone").value.trim(),
        destinataire_adresse: document.getElementById("facture-dest-adresse").value.trim(),
        destinataire_siret: document.getElementById("facture-dest-siret").value.trim(),
        lignes: validLines,
        montant_total: montantTotal,
        commentaire: document.getElementById("facture-commentaire").value.trim(),
        created_at: existing?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString()
    });

    const nextList = [...(STATE.factures || [])];
    const idx = nextList.findIndex(f => f.id === id);
    if (idx >= 0) nextList[idx] = record;
    else nextList.push(record);

    try {
        await persistFacturesList(nextList);
        closeModal("modal-facture-editor");
        renderFacturesTab();
        if (openPreviewAfter) {
            showFacturePreview(record.id);
        }
    } catch (err) {
        console.error("Erreur enregistrement facture:", err);
        alert("Erreur lors de l'enregistrement de la facture : " + (err.message || err));
    }
}

function duplicateFacture(factureId) {
    if (!hasWritePermission("factures")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const source = (STATE.factures || []).find(f => f.id === factureId);
    if (!source) return;

    openFactureModal(null);
    const titleEl = document.getElementById("modal-facture-editor-title");
    if (titleEl) titleEl.textContent = `Dupliquer la Facture N° ${source.numero}`;

    document.getElementById("facture-statut").value = "En attente";
    document.getElementById("facture-moyen-payement").value = source.moyen_payement || "Virement";
    document.getElementById("facture-dest-type").value = source.destinataire_type || "libre";
    document.getElementById("facture-dest-ref-id").value = source.destinataire_ref_id || "";
    document.getElementById("facture-dest-nom").value = source.destinataire_nom || "";
    document.getElementById("facture-dest-contact").value = source.destinataire_contact || "";
    document.getElementById("facture-dest-email").value = source.destinataire_email || "";
    document.getElementById("facture-dest-phone").value = source.destinataire_phone || "";
    document.getElementById("facture-dest-adresse").value = source.destinataire_adresse || "";
    document.getElementById("facture-dest-siret").value = source.destinataire_siret || "";
    document.getElementById("facture-commentaire").value = source.commentaire || "";

    const assocSel = document.getElementById("facture-pick-assoc");
    const salleDestSel = document.getElementById("facture-pick-salle-dest");
    if (assocSel) assocSel.value = source.destinataire_type === "association" ? (source.destinataire_ref_id || "") : "";
    if (salleDestSel) salleDestSel.value = source.destinataire_type === "salle" ? (source.destinataire_ref_id || "") : "";

    currentFactureEditorLines = (source.lignes || []).map(l => ({
        description: l.description || "",
        quantite: Number(l.quantite) || 1,
        prix_unitaire: Number(l.prix_unitaire) || 0,
        source_type: l.source_type || "libre",
        source_id: l.source_id || ""
    }));
    if (currentFactureEditorLines.length === 0) {
        currentFactureEditorLines.push({ description: "", quantite: 1, prix_unitaire: 0, source_type: "libre", source_id: "" });
    }
    renderFactureEditorLines();
}

async function toggleFactureStatutQuick(factureId) {
    if (!hasWritePermission("factures")) return;
    const nextList = [...(STATE.factures || [])];
    const idx = nextList.findIndex(f => f.id === factureId);
    if (idx < 0) return;

    const currentStatut = nextList[idx].statut || "En attente";
    const nextStatut = currentStatut === "Payée" ? "En attente" : "Payée";
    nextList[idx] = {
        ...nextList[idx],
        statut: nextStatut,
        updated_at: new Date().toISOString()
    };

    try {
        await persistFacturesList(nextList);
        renderFacturesTab();
    } catch (err) {
        console.error("Erreur mise à jour statut facture:", err);
        alert("Impossible de modifier le statut : " + (err.message || err));
    }
}

async function deleteFacture(factureId) {
    if (!hasWritePermission("factures")) {
        alert("Action non autorisée (lecture seule).");
        return;
    }
    const target = (STATE.factures || []).find(f => f.id === factureId);
    if (!target) return;
    if (!confirm(`Voulez-vous vraiment supprimer la facture N° ${target.numero} (${target.destinataire_nom}) ?`)) {
        return;
    }
    const nextList = (STATE.factures || []).filter(f => f.id !== factureId);
    try {
        await persistFacturesList(nextList);
        renderFacturesTab();
    } catch (err) {
        console.error("Erreur suppression facture:", err);
        alert("Erreur lors de la suppression : " + (err.message || err));
    }
}

/**
 * Aperçu officiel de la facture reprenant le modèle graphique du Partage du Matériel.
 */
function showFacturePreview(factureId) {
    const f = (STATE.factures || []).find(item => item.id === factureId);
    if (!f) return;

    currentPreviewFactureId = f.id;
    const emitter = getEmitterInfo();
    const logoSrc = localStorage.getItem("foyer_logo_url") || "logo.png?v=8.43";
    const dateLong = formatIsoDateLongFR(f.date_emission);
    const totalAmt = Number(f.montant_total || 0);

    const previewTitle = document.getElementById("modal-facture-preview-title");
    if (previewTitle) {
        previewTitle.textContent = `Facture N° ${f.numero} — ${f.destinataire_nom}`;
    }

    const editBtn = document.getElementById("btn-facture-preview-edit");
    if (editBtn) {
        editBtn.style.display = hasWritePermission("factures") ? "inline-flex" : "none";
    }

    // Couleurs du bandeau de statut (modèle Partage du Matériel)
    let statusBoxBg = "#fef3c7";
    let statusBoxBorder = "#f59e0b";
    let statusBoxTextColor = "#92400e";
    let statusTextHeader = `MONTANT TOTAL À PAYER : ${totalAmt.toFixed(2)} €`;
    let statusPillColor = "#d97706";
    let statusLabelUpper = "EN ATTENTE DE PAIEMENT";

    if (f.statut === "Payée") {
        statusBoxBg = "#d1fae5";
        statusBoxBorder = "#10b981";
        statusBoxTextColor = "#065f46";
        statusTextHeader = `MONTANT TOTAL ACQUITTÉ : ${totalAmt.toFixed(2)} €`;
        statusPillColor = "#059669";
        statusLabelUpper = "PAYÉE";
    } else if (f.statut === "Annulée") {
        statusBoxBg = "#fee2e2";
        statusBoxBorder = "#ef4444";
        statusBoxTextColor = "#991b1b";
        statusTextHeader = `FACTURE ANNULÉE — ${totalAmt.toFixed(2)} €`;
        statusPillColor = "#dc2626";
        statusLabelUpper = "ANNULÉE";
    }

    const destEyebrow = f.destinataire_type === "association"
        ? "Association Partenaire Destinataire"
        : (f.destinataire_type === "salle" ? "Locataire Salle des Fêtes" : "Destinataire");
    const destIcon = f.destinataire_type === "association" ? "🏢" : (f.destinataire_type === "salle" ? "🏛️" : "👤");

    let linesRowsHtml = "";
    (f.lignes || []).forEach(l => {
        const qty = Number(l.quantite) || 0;
        const pu = Number(l.prix_unitaire) || 0;
        const tot = Math.round(qty * pu * 100) / 100;
        linesRowsHtml += `
            <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 10px; font-weight: 600; color: #0f172a;">${escapeFactureHtml(l.description)}</td>
                <td style="padding: 10px; text-align: center; font-weight: 700; color: #475569;">${qty}</td>
                <td style="padding: 10px; text-align: right; color: #334155; white-space: nowrap;">${pu.toFixed(2)} €</td>
                <td style="padding: 10px; text-align: right; font-weight: 700; color: #0f172a; white-space: nowrap;">${tot.toFixed(2)} €</td>
            </tr>
        `;
    });

    if (!linesRowsHtml) {
        linesRowsHtml = `<tr><td colspan="4" style="padding: 12px; text-align: center; color: #64748b;">Aucune prestation renseignée.</td></tr>`;
    }

    const destDetailsHtml = [
        f.destinataire_contact ? `<div>👤 <strong>Contact :</strong> ${escapeFactureHtml(f.destinataire_contact)}</div>` : "",
        f.destinataire_email ? `<div>✉️ <strong>Email :</strong> ${escapeFactureHtml(f.destinataire_email)}</div>` : "",
        f.destinataire_phone ? `<div>📞 <strong>Tél :</strong> ${escapeFactureHtml(f.destinataire_phone)}</div>` : "",
        f.destinataire_adresse ? `<div>📍 <strong>Adresse :</strong> ${escapeFactureHtml(f.destinataire_adresse)}</div>` : "",
        f.destinataire_siret ? `<div style="grid-column: 1 / -1;">🏢 <strong>SIRET / RNA :</strong> ${escapeFactureHtml(f.destinataire_siret)}</div>` : ""
    ].filter(Boolean).join("");

    const htmlContent = `
        <div style="background: white; color: #0f172a; padding: 28px; border-radius: 8px; font-family: system-ui, -apple-system, sans-serif;">
            <!-- Header with Logo and Emitter Info (Modèle Partage du Matériel) -->
            <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 20px; border-bottom: 2px solid #4338ca; padding-bottom: 16px; margin-bottom: 20px;">
                <div style="display: flex; align-items: center; gap: 16px; flex: 1; min-width: 260px;">
                    <img src="${escapeFactureHtml(logoSrc)}" alt="Logo Foyer Rural" style="max-height: 65px; max-width: 130px; object-fit: contain;">
                    <div style="flex: 1; min-width: 0;">
                        <div style="font-size: 1.25rem; font-weight: 800; color: #4338ca; line-height: 1.25;">${escapeFactureHtml(emitter.nom || "Foyer Rural d'Esnoms au Val")}</div>
                        ${emitter.status ? `<div style="font-size: 0.8rem; color: #475569; margin-top: 2px;">${escapeFactureHtml(emitter.status)}</div>` : ""}
                        ${emitter.adresse ? `<div style="font-size: 0.8rem; color: #475569; margin-top: 2px;">${escapeFactureHtml(emitter.adresse)}</div>` : ""}
                        <div style="font-size: 0.8rem; color: #475569; margin-top: 2px;">
                            ${[emitter.email, emitter.phone].filter(Boolean).map(escapeFactureHtml).join(" • ")}
                        </div>
                        ${emitter.siret ? `<div style="font-size: 0.76rem; color: #64748b; margin-top: 2px;">RNA / SIRET : ${escapeFactureHtml(emitter.siret)}</div>` : ""}
                    </div>
                </div>
                <div style="background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px 16px; border-radius: 8px; flex: 1; max-width: 380px; min-width: 260px; box-sizing: border-box; margin-left: auto;">
                    <div style="font-size: 1.1rem; font-weight: 800; color: #1e1b4b; text-transform: uppercase; text-align: right; letter-spacing: 0.04em;">
                        ${escapeFactureHtml(f.titre_document || "FACTURE")}
                    </div>
                    <div style="font-size: 0.85rem; color: #1e293b; margin-top: 8px; display: flex; flex-direction: column; gap: 6px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                            <strong style="color: #475569; white-space: nowrap;">N° Facture :</strong>
                            <span style="font-weight: 800; color: #0f172a; font-family: ui-monospace, monospace; font-size: 0.92rem;">${escapeFactureHtml(f.numero)}</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                            <strong style="color: #475569; white-space: nowrap;">Date d'émission :</strong>
                            <span style="font-weight: 600; color: #0f172a;">${escapeFactureHtml(dateLong)}</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                            <strong style="color: #475569; white-space: nowrap;">Exercice comptable :</strong>
                            <span style="font-weight: 800; color: #4338ca;">${escapeFactureHtml(f.exercice)}</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                            <strong style="color: #475569; white-space: nowrap;">Statut :</strong>
                            <span style="font-weight: 800; color: ${statusPillColor}; font-size: 0.8rem;">${statusLabelUpper}</span>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Recipient Box -->
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 20px;">
                <div style="font-size: 0.72rem; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">${destEyebrow}</div>
                <div style="font-size: 1.08rem; font-weight: 700; color: #0f172a; margin-bottom: ${destDetailsHtml ? "8px" : "0"};">
                    ${destIcon} ${escapeFactureHtml(f.destinataire_nom)}
                </div>
                ${destDetailsHtml ? `<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 6px 12px; font-size: 0.83rem; color: #334155;">${destDetailsHtml}</div>` : ""}
            </div>

            <!-- Table: Détail des Prestations -->
            <h3 style="font-size: 0.95rem; color: #1e1b4b; margin: 0 0 10px 0; font-weight: 700;">Détail des Prestations &amp; Articles Facturés</h3>
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 22px; font-size: 0.84rem;">
                <thead>
                    <tr style="background: #f1f5f9; color: #334155; text-align: left;">
                        <th style="padding: 10px; border-bottom: 2px solid #cbd5e1;">Désignation / Prestation</th>
                        <th style="padding: 10px; text-align: center; width: 90px; border-bottom: 2px solid #cbd5e1;">Quantité</th>
                        <th style="padding: 10px; text-align: right; width: 120px; border-bottom: 2px solid #cbd5e1;">Prix Unitaire</th>
                        <th style="padding: 10px; text-align: right; width: 120px; border-bottom: 2px solid #cbd5e1;">Montant</th>
                    </tr>
                </thead>
                <tbody>
                    ${linesRowsHtml}
                </tbody>
            </table>

            <!-- Summary Status & Total Box (Modèle Partage du Matériel) -->
            <div style="background: ${statusBoxBg}; border: 2px solid ${statusBoxBorder}; border-radius: 8px; padding: 18px; text-align: center; margin-bottom: 22px;">
                <div style="font-size: 1.15rem; font-weight: 800; color: ${statusBoxTextColor};">
                    ${statusTextHeader}
                </div>
                <div style="font-size: 0.83rem; color: ${statusBoxTextColor}; margin-top: 6px;">
                    TVA non applicable, art. 293 B du CGI — Association Loi 1901 à but non lucratif.
                    ${f.moyen_payement ? ` • Mode de règlement : <strong>${escapeFactureHtml(f.moyen_payement)}</strong>` : ""}
                </div>
                ${f.commentaire ? `<div style="font-size: 0.82rem; color: ${statusBoxTextColor}; margin-top: 8px; padding-top: 8px; border-top: 1px dashed ${statusBoxBorder}; font-style: italic;">${escapeFactureHtml(f.commentaire)}</div>` : ""}
            </div>

            <!-- Payment IBAN Area -->
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 26px;">
                <div style="font-weight: 700; color: #1e1b4b; font-size: 0.85rem; margin-bottom: 4px;">Règlement par virement bancaire (RIB / IBAN du Foyer) :</div>
                <div style="font-size: 0.84rem; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #0f172a; white-space: pre-wrap;">${escapeFactureHtml(emitter.iban || "À renseigner dans Paramètres → Coordonnées Émetteur")}</div>
            </div>

            <!-- Signatures area -->
            <div style="display: flex; justify-content: space-between; gap: 20px; flex-wrap: wrap; margin-top: 26px; padding-top: 18px; border-top: 1px dashed #cbd5e1; font-size: 0.85rem; color: #475569;">
                <div>
                    <div style="font-weight: 700; color: #0f172a;">Pour le ${escapeFactureHtml(emitter.nom || "Foyer Rural")}</div>
                    <div>Le Trésorier / Le Président</div>
                    <small style="color: #94a3b8;">Signature &amp; Cachet</small>
                </div>
                <div style="text-align: right;">
                    <div style="font-weight: 700; color: #0f172a;">Pour ${escapeFactureHtml(f.destinataire_nom)}</div>
                    <div>Signature &amp; Mention « Bon pour accord »</div>
                </div>
            </div>
        </div>
    `;

    const container = document.getElementById("facture-printable-content");
    if (container) container.innerHTML = htmlContent;
    openModal("modal-facture-preview");
    safeCreateIcons();
}

function editCurrentPreviewFacture() {
    if (!currentPreviewFactureId) return;
    const id = currentPreviewFactureId;
    closeModal("modal-facture-preview");
    openFactureModal(id);
}

function downloadFacturePDF() {
    const f = (STATE.factures || []).find(item => item.id === currentPreviewFactureId);
    const num = f ? f.numero : generateFactureNumber();
    const filename = `Facture_${num}.pdf`;
    generatePDFFromElement("facture-printable-content", filename);
}

function sendFactureByEmail() {
    const f = (STATE.factures || []).find(item => item.id === currentPreviewFactureId);
    if (!f) return;

    const filename = `Facture_${f.numero}.pdf`;
    const destNom = f.destinataire_nom || "Client";
    const destEmail = f.destinataire_email || "";

    generatePDFFromElement("facture-printable-content", filename, () => {
        const subject = encodeURIComponent(`Facture N° ${f.numero} - Foyer Rural d'Esnoms au Val`);
        const bodyText = `Bonjour ${destNom},\n\nVeuillez trouver ci-joint la facture N° ${f.numero} d'un montant de ${Number(f.montant_total || 0).toFixed(2)} € établie par le Foyer Rural d'Esnoms au Val.\n\nNOTE IMPORTANTE : Le fichier PDF "${filename}" vient d'être téléchargé sur votre appareil. Pensez à le joindre à cet e-mail avant de l'envoyer.\n\nCordialement,\nLe Foyer Rural d'Esnoms au Val`;
        const body = encodeURIComponent(bodyText);
        window.location.href = `mailto:${encodeURIComponent(destEmail)}?subject=${subject}&body=${body}`;
        alert(`Le fichier PDF '${filename}' a été généré et téléchargé.\n\nVotre messagerie par défaut s'ouvre avec le destinataire (${destEmail || "à compléter"}) et le sujet préremplis.\n\nN'oubliez pas de joindre le PDF téléchargé à votre e-mail !`);
    });
}

function appendFacturesSheetToWorkbook(wb) {
    const factures = [...(STATE.factures || [])].sort((a, b) =>
        String(b.numero || "").localeCompare(String(a.numero || ""))
    );
    const rows = [
        [
            "N° Facture (AAMMJJHHMM)", "Date d'émission", "Exercice", "Destinataire",
            "Type Destinataire", "Contact", "Email", "Téléphone",
            "Détail des lignes", "Montant Total (€)", "Statut", "Mode de règlement", "Commentaire"
        ]
    ];
    factures.forEach(f => {
        const detail = (f.lignes || [])
            .map(l => `${l.quantite} x ${l.description} (${Number(l.prix_unitaire || 0).toFixed(2)} €)`)
            .join(" | ");
        rows.push([
            f.numero || "",
            f.date_emission || "",
            f.exercice || "",
            f.destinataire_nom || "",
            f.destinataire_type === "association" ? "Association partenaire" : (f.destinataire_type === "salle" ? "Réservation Salle" : "Libre"),
            f.destinataire_contact || "",
            f.destinataire_email || "",
            f.destinataire_phone || "",
            detail,
            Number(f.montant_total || 0),
            f.statut || "En attente",
            f.moyen_payement || "",
            f.commentaire || ""
        ]);
    });
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [
        { wch: 22 }, { wch: 15 }, { wch: 14 }, { wch: 28 },
        { wch: 20 }, { wch: 22 }, { wch: 26 }, { wch: 16 },
        { wch: 48 }, { wch: 16 }, { wch: 14 }, { wch: 16 }, { wch: 30 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, "Factures");
    return factures.length;
}

