package dev.aven2.watch

import org.json.JSONObject

/**
 * One short word per exercise for the Now Bar: with its set number no more than the seven letters or so that stand whole there
 * (seen on his watch, 30 Dec). The first rule that fits an exercise's id counts, so the narrower ones stand first. NamesTest goes
 * through the whole catalogue. Danish gym words where they fit; "Lunge" and "Row" stay, for "Udfald 2" would be cut.
 */
object Names {
    const val WORD = 5
    private val RULES: List<Triple<String, String, String>> = """
        calf|Calf|Læg          | leg-press|Press|Pres     | leg-curl|Curl|Curl       | leg-extension|Legs|Ben    | knee-raise|Knees|Knæ
        leg-raise|Legs|Ben     | nordic|Curl|Curl         | good-morning|GM|GM       | rdl|RDL|RDL               | romanian|RDL|RDL
        deadlift|Dead|Død      | rack-pull|Rack|Rack      | close-grip-bench|Bench|Bænk | bench-dip|Dips|Dips    | bench-press|Bench|Bænk
        floor-press|Floor|Gulv | svend|Svend|Svend        | shoulder-press|Press|Pres | overhead-press|OHP|OHP    | push-press|Press|Pres
        arnold|Press|Pres      | landmine|Press|Pres      | pallof|Core|Core         | kb-press|Press|Pres       | press|Press|Pres
        dip|Dips|Dips          | push-up|Push|Arm         | fly|Fly|Fly              | pec-deck|Fly|Fly          | pullover|Pull|Træk
        pulldown|Lats|Lats     | rowing|Row|Ro            | row|Row|Ro               | face-pull|Face|Face       | pull-apart|Band|Bånd
        pull-up|Pull|Pull      | chin-up|Chin|Chin        | back-extension|Back|Ryg  | tricep-ext|Tri|Tri        | cable-extension|Tri|Tri
        pushdown|Tri|Tri       | kickback|Kick|Kick       | skull|Skull|Skull        | y-raise|Raise|Løft        | raise|Raise|Løft
        shrug|Shrug|Nakke      | rotation|Cuff|Cuff       | curl|Curl|Curl           | split-squat|Split|Split   | jump-squat|Jump|Hop
        squat|Squat|Squat      | wall-sit|Wall|Væg        | lunge|Lunge|Lunge        | hip-thrust|Hip|Hofte      | glute-bridge|Hip|Hofte
        hip-|Hip|Hofte         | swing|Swing|Swing        | step-up|Step|Step        | plank|Plank|Plank         | crunch|Abs|Mave
        sit-up|Abs|Mave        | ab-wheel|Wheel|Hjul      | twist|Twist|Twist        | dead-bug|Bug|Bug          | woodchop|Chop|Chop
        hollow|Hold|Hold       | mountain|Climb|Climb     | carry|Carry|Bær          | dead-hang|Hang|Hæng       | sled|Sled|Slæde
        clean|Clean|Clean      | snatch|Snat.|Snat.       | get-up|TGU|TGU           | thruster|Thrus|Thrus      | burpee|Burp.|Burp.
        box-jump|Box|Kasse     | battle|Ropes|Reb         | slam|Slam|Slam           | rope-climb|Rope|Tov       | jump-rope|Skip|Sjip
        treadmill|Run|Løb      | run|Run|Løb              | bike|Bike|Cykel          | cycling|Bike|Cykel        | incline-walk|Walk|Gang
        walk|Walk|Gang         | wrestling|Drill|Drill    | sprawl|Spraw|Spraw       | cross-trainer|Cross|Cross | stair|Stair|Trap.
        ski|Ski|Ski            | swim|Swim|Svøm
    """.split('\n', '|').map { it.trim() }.filter { it.isNotEmpty() }.chunked(3).map { Triple(it[0], it[1], it[2]) }

    /** The word for an exercise, or null when there is no good short one: then it is "Set". */
    fun word(id: String, name: String, lang: String): String? =
        RULES.firstOrNull { it.first in id }?.let { if (lang == "da") it.third else it.second }
            ?: name.split(' ', '-').filter { it.length in 3..WORD && it[0].isLetter() }.let { w -> w.firstOrNull { it[0].isUpperCase() } ?: w.firstOrNull() }

    /** "Bench 2": the set he is on, numbered as everywhere else, warm-ups without a number. */
    fun bar(set: JSONObject, sets: List<JSONObject>, lang: String): String {
        val word = word(set.getString("exerciseId"), set.getString("exercise"), lang) ?: if (lang == "da") "Sæt" else "Set"
        return if (set.getString("type") == "warmup") word else "$word ${number(set, sets).first}"
    }

    /** Which set of the exercise, and of how many. */
    fun number(set: JSONObject, sets: List<JSONObject>): Pair<Int, Int> {
        val mine = sets.filter { it.getString("slotId") == set.getString("slotId") && it.getString("type") != "warmup" && !it.has("out") }
        return mine.indexOfFirst { it.getString("id") == set.getString("id") } + 1 to mine.size
    }
}
