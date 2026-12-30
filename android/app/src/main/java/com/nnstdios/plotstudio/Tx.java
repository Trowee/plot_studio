package com.nnstdios.plotstudio;

import android.content.Context;

import java.util.HashMap;
import java.util.Map;

/** Notification texts in the language chosen in the app; everything on screen is translated in src/core/sr.ts. */
final class Tx {
    private static final Map<String, String> SR = new HashMap<>();
    static {
        SR.put("Drawing in progress", "Crtanje u toku");
        SR.put("Finished and updates", "Gotovo i ažuriranja");
        SR.put("Drawing", "Crtanje");
        SR.put("Pause", "Pauza");
        SR.put("Stop", "Prekini");
        SR.put("Drawing finished", "Crtež je gotov");
        SR.put("Take the paper off and enjoy.", "Skini papir i uživaj.");
        SR.put("Drawing stopped", "Crtanje je stalo");
        SR.put("Paused", "Pauza");
        SR.put("The pen is up. Resume from the app.", "Olovka je gore. Nastavi iz aplikacije.");
        SR.put("Plot Studio is updated", "Plot Studio je ažuriran");
        SR.put("Tap to open the new version.", "Dodirni da otvoriš novu verziju.");
        SR.put("Lost connection to the printer", "Izgubljena je veza sa štampačem");
        SR.put("The printer stopped", "Štampač se zaustavio");
        SR.put("A normal print is running", "Obična štampa je u toku");
        SR.put("The motors turned off. Home again", "Motori su se ugasili. Treba novi Home");
        SR.put("A Z offset is set in Fluidd. Set it back to 0", "U Fluidd-u je uključen offset. Vrati ga na 0");
        SR.put("The printer no longer has this drawing", "Štampač više nema ovaj crtež");
        SR.put("The printer stopped in the middle of the drawing", "Štampač je stao usred crteža");
        SR.put("The printer sent an unknown answer", "Štampač je poslao nepoznat odgovor");
    }
    static void set(Context c, String lang) { c.getSharedPreferences("app", Context.MODE_PRIVATE).edit().putString("lang", lang).apply(); }
    static String t(Context c, String en) {
        String s = "sr".equals(c.getSharedPreferences("app", Context.MODE_PRIVATE).getString("lang", "en")) ? SR.get(en) : null;
        return s == null ? en : s;
    }
}
