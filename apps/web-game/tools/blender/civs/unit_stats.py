"""Unit reference numbers from the Ministry of War community wiki (mow.fandom.com pages
Rome, Egypt, Persia and China), kept as design reference and shown on the unit cards. They
are not the balance Project Civilization runs on; that lives in the backend's GAME_CONFIG.
`None` means the wiki page doesn't list the value. Names are in the wiki's own spelling.

Each row: (name, hp, attack, defense, range, speed)
"""

UNIT_STATS = {
    "rome": {
        "foot": [
            ("Roman Warrior", 70, 6, 18, "1", 8), ("Elite Roman Warrior", 110, 9, 22, "1", 8),
            ("Roman Guard Warrior", 170, 10.5, 25, "1", 8), ("Imperial Roman Warrior", 250, 12, 35, "1", 9),
        ],
        "pike": [
            ("Pikeman", 70, 7.5, 10, "1", 8), ("Elite Pikeman", 110, 10.5, 15, "1", 8),
            ("Guard Pikeman", 170, 12, 20, "1", 9), ("Imperial Pikeman", 250, 13.5, 30, "1", 10),
        ],
        "archer": [
            ("Crossbowman", 45, 6, 10, "1-6", 6), ("Elite Crossbowman", 60, 9, 15, "1-6", 6),
            ("Guard Crossbowman", 90, 10.5, 20, "1-6", 7), ("Imperial Crossbowman", 150, 12, 25, "1-6", 8),
        ],
        "cavalry": [
            ("Heavy Cavalier", 80, 12, 10, "1", 14), ("Elite Heavy Cavalier", 120, 14, 15, "1", 15),
            ("Guard Heavy Cavalier", 180, 18, 20, "1", 16), ("Imperial Heavy Cavalier", 260, 20, 30, "1", 17),
        ],
        "special": [("Armored Knight", 500, 60, 75, "1", 18), ("Gladiator", 400, 90, 36, "1-6", 11)],
    },
    "egypt": {
        "foot": [
            ("Desert Axemen", 70, 6, 15, "1", 7), ("Elite Desert Axemen", 110, 9, 20, "1", 7),
            ("Desert Guard Axemen", 170, 10.5, 25, "1", 8), ("Imperial Desert Axemen", 250, 12, 35, "1", 9),
        ],
        "pike": [
            ("Desert Pikemen", 70, 7.5, 10, "2", 8), ("Elite Desert Pikemen", 110, 10.5, 15, "2", 8),
            ("Desert Guard Pikemen", 170, 12, 20, "2", 9), ("Imperial Desert Pikemen", 250, 13.5, 30, "2", 10),
        ],
        "archer": [
            ("Pharaoh Archer", 30, 6, 10, "1-7", 6), ("Elite Pharaoh Archer", 30, 9, 15, "1-7", 6),
            ("Guard Pharaoh Archer", 30, 10.5, 20, "1-7", 7), ("Imperial Pharaoh Archer", 30, 12, 25, "1-7", 8),
        ],
        "cavalry": [
            ("Desert Cavalry", 80, 24, 10, "1", 14), ("Elite Desert Cavalry", 120, 28, 15, "1", 15),
            ("Guard Desert Cavalry", 180, 36, 20, "1", 16), ("Imperial Desert Cavalry", 260, 40, 30, "1", 17),
        ],
        "special": [("Chariot", 600, 90, 75, "1-7", 16), ("Anubis Guard", 400, 60, 36, "1", 11)],
    },
    "persia": {
        "foot": [
            ("Persian Warrior", 70, 7.6, 15, None, None), ("Elite Persian Warrior", 110, 11.3, 20, None, None),
            ("Persian Guard Warrior", 170, 13.2, 25, None, None), ("Imperial Persian Warrior", 250, 15.1, 30, None, None),
        ],
        "pike": [
            ("Oriental Footman", 70, 9.5, 10, None, None), ("Elite Oriental Footman", 110, 13.2, 15, None, None),
            ("Oriental Guard Infantry", 170, 15.1, 20, None, None), ("Imperial Oriental Footman", 250, 17, 25, None, None),
        ],
        "archer": [
            ("Arbalest", 30, 6.3, 10, None, None), ("Elite Arbalest", 45, 9.5, 15, None, None),
            ("Guard Arbalest", 65, 11, 20, None, None), ("Imperial Arbalest", 90, 12.6, 25, None, None),
        ],
        "cavalry": [
            ("Camel Rider", 80, 27.7, 10, None, None), ("Elite Camel Rider", 120, 32.3, 15, None, None),
            ("Guard Camel Rider", 180, 41.6, 20, None, None), ("Imperial Camel Rider", 260, 46.2, 25, None, None),
        ],
        "special": [("Persian War Elephant", 700, 94.5, 45, None, 12), ("Muslim Cavalier", 500, 69.3, 75, None, 17)],
    },
    "zhongguo": {
        "foot": [
            ("Peltast", 70, 5.1, 18, "1", None), ("Elite Peltast", 110, 7.6, 22, "1", None),
            ("Guard Peltast", 170, 8.9, 27, "1", None), ("Imperial Peltast", 250, 10.2, 35, "1", None),
        ],
        "pike": [
            ("Halberdier", 70, 6.4, 12, "1", None), ("Elite Halberdier", 110, 8.9, 18, "1", None),
            ("Guard Halberdier", 170, 10.2, 25, "1", None), ("Imperial Halberdier", 250, 11.5, 30, "1", None),
        ],
        "archer": [
            ("Archer", 45, 5.5, 10, "1-6", None), ("Elite Archer", 60, 8.2, 15, "1-6", None),
            ("Guard Archer", 90, 9.6, 20, "1-6", None), ("Imperial Archer", 150, 11, 25, "1-6", None),
        ],
        "cavalry": [
            ("Cavalry", 80, 21.2, 15, "1", None), ("Elite Cavalry", 120, 24.7, 20, "1", None),
            ("Guard Cavalry", 180, 31.8, 25, "1", None), ("Imperial Cavalry", 260, 35.3, 35, "1", None),
        ],
        "special": [("Chu-Ko-Nu", 400, 29.4, 40, "1-6", 10), ("Mangudai", 600, 52.9, 75, "1", 16)],
    },
}

TIER_NAMES = ("Regular", "Elite", "Guard", "Imperial")
