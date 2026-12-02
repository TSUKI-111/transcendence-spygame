# M2/M3 preset avatar contract

Cette livraison concerne les avatars prédéfinis fournis localement par M3.
Elle ne supprime pas l’exigence d’upload mentionnée pour le Sprint 4 : son
remplacement doit être confirmé par l’équipe.

## Champ `avatarId`

`avatarId` est un entier JSON compris entre `1` et `8`, correspondant aux huit
images locales de M3. À l’inscription, le champ est optionnel : son absence
est acceptée et stockée comme `null`. En revanche, `avatarId: null` est refusé
avec HTTP 400, comme les chaînes (y compris `"1"`), URL, booléens, tableaux,
objets, décimaux et valeurs hors de l’intervalle.

Exemple accepté :

```json
{
  "username": "simo_04",
  "displayName": "Simo",
  "email": "simo@example.com",
  "password": "Une phrase secrete pour tester",
  "avatarId": 8
}
```

Exemple de réponse publique :

```json
{
  "id": 42,
  "username": "simo_04",
  "displayName": "Simo",
  "avatarId": 8,
  "avatarUrl": null
}
```

La même propriété est retournée par `POST /auth/register`, `GET /auth/me`,
`PUT /auth/me` (une modification de `displayName` conserve l’avatar) et les
réponses Friends. `avatarUrl` reste présent pour compatibilité et conserve son
comportement actuel (`null`). Les anciens utilisateurs et les inscriptions sans
champ ont `avatarId: null`; le frontend affiche alors l’avatar `1`.

Les réponses publiques n’exposent jamais `email`, `passwordHash` ni les
données de session.

## Migration et déploiement

La migration additive ajoute `users.avatarId` nullable et une contrainte SQL
autorisant uniquement `NULL` ou `1..8`. Elle ne modifie aucune migration
historique et laisse les lignes existantes à `NULL`.

Après relecture M5, générer le client puis appliquer les migrations :

```sh
cd backend
npx prisma generate
npx prisma migrate deploy
```

La modification ultérieure de l’avatar (route dédiée ou upload) est hors
périmètre de cette livraison. Les contrats spécialisés Rooms/Chat/Game ne
changent pas dans M2 ; leur ajout d’avatar devra être coordonné avec leurs
consommateurs M3/M4/M5.
