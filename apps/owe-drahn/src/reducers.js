import { combineReducers } from "redux";

import authReducer from "./auth/auth.reducer";
import feedReducer from "./game/Feed/feed.reducer";
import gameReducer from "./game/game.reducer";
import homeReducer from "./home/home.reducer.js";
import socketReducer from "./socket/socket.reducer";
import settingsReducer from "./settings/settings.reducer";

export const createRootReducer = () =>
    combineReducers({
        auth: authReducer,
        home: homeReducer,
        feed: feedReducer,
        game: gameReducer,
        socket: socketReducer,
        settings: settingsReducer
    });
