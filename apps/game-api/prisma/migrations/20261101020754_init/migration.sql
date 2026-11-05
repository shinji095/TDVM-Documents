-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "exp" BIGINT NOT NULL DEFAULT 0,
    "civilization_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "civilizations" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "config_version" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "civilizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cities" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "map_width" INTEGER NOT NULL DEFAULT 10,
    "map_height" INTEGER NOT NULL DEFAULT 10,
    "last_resource_update_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "city_tiles" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "grid_x" INTEGER NOT NULL,
    "grid_y" INTEGER NOT NULL,
    "terrain_type" TEXT NOT NULL DEFAULT 'NORMAL',
    "is_buildable" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "city_tiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_resources" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "resource_code" TEXT NOT NULL,
    "amount" BIGINT NOT NULL DEFAULT 0,
    "production_remainder" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resource_ledger" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "resource_code" TEXT NOT NULL,
    "amount_delta" BIGINT NOT NULL,
    "balance_after" BIGINT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resource_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buildings" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "building_code" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "grid_x" INTEGER NOT NULL,
    "grid_y" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "buildings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "construction_queues" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "building_id" TEXT,
    "building_code" TEXT NOT NULL,
    "target_level" INTEGER NOT NULL,
    "grid_x" INTEGER NOT NULL,
    "grid_y" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "started_at" TIMESTAMP(3) NOT NULL,
    "completes_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "construction_queues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "army_units" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "unit_code" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "army_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_queues" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "unit_code" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "started_at" TIMESTAMP(3) NOT NULL,
    "completes_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_queues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "battles" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "npc_enemy_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "result" TEXT NOT NULL,
    "random_seed" TEXT NOT NULL,
    "combat_config_version" INTEGER NOT NULL,
    "total_rounds" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "battles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "battle_armies" (
    "id" TEXT NOT NULL,
    "battle_id" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "unit_code" TEXT NOT NULL,
    "initial_quantity" INTEGER NOT NULL,
    "remaining_quantity" INTEGER NOT NULL,
    "casualties" INTEGER NOT NULL,

    CONSTRAINT "battle_armies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "battle_rounds" (
    "id" TEXT NOT NULL,
    "battle_id" TEXT NOT NULL,
    "round_number" INTEGER NOT NULL,
    "attacker_state" JSONB NOT NULL,
    "defender_state" JSONB NOT NULL,
    "damage_details" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "battle_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "battle_rewards" (
    "id" TEXT NOT NULL,
    "battle_id" TEXT NOT NULL,
    "wood" BIGINT NOT NULL DEFAULT 0,
    "stone" BIGINT NOT NULL DEFAULT 0,
    "food" BIGINT NOT NULL DEFAULT 0,
    "gold" BIGINT NOT NULL DEFAULT 0,
    "exp" BIGINT NOT NULL DEFAULT 0,
    "claimed_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "battle_rewards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "npc_enemies" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "composition" JSONB NOT NULL,
    "rewards" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "npc_enemies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_quests" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "quest_code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "progress" JSONB NOT NULL,
    "completed_at" TIMESTAMP(3),
    "claimed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_quests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_config_versions" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "config" JSONB NOT NULL,
    "checksum" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activated_at" TIMESTAMP(3),

    CONSTRAINT "game_config_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "operation_type" TEXT NOT NULL,
    "response_payload" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "players_user_id_key" ON "players"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "players_username_key" ON "players"("username");

-- CreateIndex
CREATE UNIQUE INDEX "civilizations_code_key" ON "civilizations"("code");

-- CreateIndex
CREATE UNIQUE INDEX "cities_player_id_key" ON "cities"("player_id");

-- CreateIndex
CREATE UNIQUE INDEX "city_tiles_city_id_grid_x_grid_y_key" ON "city_tiles"("city_id", "grid_x", "grid_y");

-- CreateIndex
CREATE UNIQUE INDEX "player_resources_city_id_resource_code_key" ON "player_resources"("city_id", "resource_code");

-- CreateIndex
CREATE INDEX "resource_ledger_city_id_created_at_idx" ON "resource_ledger"("city_id", "created_at");

-- CreateIndex
CREATE INDEX "resource_ledger_source_type_source_id_idx" ON "resource_ledger"("source_type", "source_id");

-- CreateIndex
CREATE INDEX "buildings_city_id_building_code_idx" ON "buildings"("city_id", "building_code");

-- CreateIndex
CREATE INDEX "buildings_city_id_grid_x_grid_y_idx" ON "buildings"("city_id", "grid_x", "grid_y");

-- CreateIndex
CREATE INDEX "construction_queues_city_id_status_idx" ON "construction_queues"("city_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "army_units_city_id_unit_code_key" ON "army_units"("city_id", "unit_code");

-- CreateIndex
CREATE INDEX "training_queues_city_id_status_idx" ON "training_queues"("city_id", "status");

-- CreateIndex
CREATE INDEX "battles_city_id_created_at_idx" ON "battles"("city_id", "created_at");

-- CreateIndex
CREATE INDEX "battles_npc_enemy_id_created_at_idx" ON "battles"("npc_enemy_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "battle_armies_battle_id_side_unit_code_key" ON "battle_armies"("battle_id", "side", "unit_code");

-- CreateIndex
CREATE UNIQUE INDEX "battle_rounds_battle_id_round_number_key" ON "battle_rounds"("battle_id", "round_number");

-- CreateIndex
CREATE UNIQUE INDEX "battle_rewards_battle_id_key" ON "battle_rewards"("battle_id");

-- CreateIndex
CREATE UNIQUE INDEX "npc_enemies_code_key" ON "npc_enemies"("code");

-- CreateIndex
CREATE UNIQUE INDEX "player_quests_player_id_quest_code_key" ON "player_quests"("player_id", "quest_code");

-- CreateIndex
CREATE UNIQUE INDEX "game_config_versions_version_key" ON "game_config_versions"("version");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_player_id_idempotency_key_key" ON "idempotency_keys"("player_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_civilization_id_fkey" FOREIGN KEY ("civilization_id") REFERENCES "civilizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cities" ADD CONSTRAINT "cities_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "city_tiles" ADD CONSTRAINT "city_tiles_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_resources" ADD CONSTRAINT "player_resources_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buildings" ADD CONSTRAINT "buildings_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "construction_queues" ADD CONSTRAINT "construction_queues_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "construction_queues" ADD CONSTRAINT "construction_queues_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "army_units" ADD CONSTRAINT "army_units_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_queues" ADD CONSTRAINT "training_queues_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "battles" ADD CONSTRAINT "battles_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "battles" ADD CONSTRAINT "battles_npc_enemy_id_fkey" FOREIGN KEY ("npc_enemy_id") REFERENCES "npc_enemies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "battle_armies" ADD CONSTRAINT "battle_armies_battle_id_fkey" FOREIGN KEY ("battle_id") REFERENCES "battles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "battle_rounds" ADD CONSTRAINT "battle_rounds_battle_id_fkey" FOREIGN KEY ("battle_id") REFERENCES "battles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "battle_rewards" ADD CONSTRAINT "battle_rewards_battle_id_fkey" FOREIGN KEY ("battle_id") REFERENCES "battles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_quests" ADD CONSTRAINT "player_quests_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
