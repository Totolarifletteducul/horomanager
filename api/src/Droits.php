<?php
declare(strict_types=1);

namespace Horo;

/**
 * Qui peut écrire quoi depuis l'application (file d'envoi PowerSync).
 *
 * La base protège déjà l'essentiel (RLS par atelier, factures verrouillées,
 * contrôle qualité…). Ces droits ajoutent la règle « par rôle ».
 * À ajuster ici, en un seul endroit, si l'atelier le souhaite.
 */
final class Droits
{
    private const TOUS = ['proprietaire', 'horloger', 'comptoir'];
    private const ATELIER = ['proprietaire', 'horloger'];
    private const PROPRIO = ['proprietaire'];

    /**
     * Tables modifiables par l'app, avec les rôles autorisés à créer / modifier.
     * @var array<string, list<string>>
     */
    public const ECRITURE = [
        'ateliers'               => self::PROPRIO,   // modification seulement
        'membres'                => self::PROPRIO,   // modification seulement
        'prestations'            => self::PROPRIO,
        'clients'                => self::TOUS,
        'montres'                => self::TOUS,
        'reparations'            => self::TOUS,
        'temps_passes'           => self::TOUS,
        'mesures_reglage'        => self::TOUS,
        'tests_etancheite'       => self::TOUS,
        'photos'                 => self::TOUS,
        'devis'                  => self::TOUS,
        'devis_lignes'           => self::TOUS,
        'factures'               => self::TOUS,
        'facture_lignes'         => self::TOUS,
        'paiements'              => self::TOUS,
        'avoirs'                 => self::PROPRIO,
        'avoir_lignes'           => self::PROPRIO,
        'fournisseurs'           => self::ATELIER,
        'pieces'                 => self::ATELIER,
        'pieces_fournisseurs'    => self::ATELIER,
        'commandes_fournisseurs' => self::ATELIER,
        'commande_lignes'        => self::ATELIER,
        'mouvements_stock'       => self::ATELIER,
    ];

    /**
     * Suppressions autorisées par rôle (les autres rôles : refus).
     * @var array<string, list<string>>
     */
    public const SUPPRESSION = [
        'proprietaire' => [
            'prestations', 'clients', 'montres', 'reparations', 'temps_passes', 'mesures_reglage',
            'tests_etancheite', 'photos', 'devis', 'devis_lignes', 'factures', 'facture_lignes',
            'paiements', 'avoirs', 'avoir_lignes', 'fournisseurs', 'pieces', 'pieces_fournisseurs',
            'commandes_fournisseurs', 'commande_lignes',
        ],
        // facture_lignes : seulement sur une facture en brouillon (la base refuse sur une émise)
        'horloger' => [
            'temps_passes', 'mesures_reglage', 'tests_etancheite', 'photos', 'devis_lignes', 'facture_lignes', 'commande_lignes',
            'pieces_fournisseurs',
        ],
        'comptoir' => ['photos', 'devis_lignes', 'facture_lignes'],
    ];

    /** Journaux : on ajoute des lignes, on ne les modifie ni ne les supprime. */
    public const JOURNAUX = ['mouvements_stock'];

    /** Tables qu'on modifie mais qu'on ne crée pas depuis l'app. */
    public const MODIFICATION_SEULE = ['ateliers', 'membres'];

    /**
     * Colonnes que l'app ne peut jamais fixer : le serveur les calcule.
     * (public_token, lui, peut être créé par l'app — UUID aléatoire — pour
     * imprimer le QR code du bon de dépôt avant même la synchronisation.)
     * Elles sont ignorées silencieusement si l'app les envoie.
     */
    public const COLONNES_INTERDITES = [
        'id', 'atelier_id', 'numero', 'total_ht_centimes', 'total_tva_centimes', 'total_ttc_centimes',
        'created_at', 'updated_at', 'relance_envoyee_le', 'nb_relances',
        'legacy_id', 'anonymise_le', 'utilisateur_id',
        // ateliers : préfixes de numérotation, réservés à l'administration
        'prefixe_reparation', 'prefixe_devis', 'prefixe_facture', 'prefixe_avoir', 'prefixe_commande',
    ];

    public static function tableModifiable(string $table): bool
    {
        return isset(self::ECRITURE[$table]);
    }

    public static function peutEcrire(string $role, string $table): bool
    {
        return in_array($role, self::ECRITURE[$table] ?? [], true);
    }

    public static function peutSupprimer(string $role, string $table): bool
    {
        return in_array($table, self::SUPPRESSION[$role] ?? [], true);
    }
}
