-- CreateTable
CREATE TABLE "player_items" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "player_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "player_items_city_id_item_code_key" ON "player_items"("city_id", "item_code");

-- AddForeignKey
ALTER TABLE "player_items" ADD CONSTRAINT "player_items_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

