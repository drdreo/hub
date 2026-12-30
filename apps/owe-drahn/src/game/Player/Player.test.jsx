import { configureStore } from "@reduxjs/toolkit";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, expect, it } from "vitest";
import Player from "./Player";

afterEach(cleanup);

const show = rank =>
    render(
        <Provider store={configureStore({ reducer: { socket: () => ({ clientId: "me" }) } })}>
            <Player player={{ id: "anna", username: "Anna", life: 6, rank }} />
        </Provider>
    );

it("shows the badge of the rank", () => {
    show(22);
    expect(screen.getByAltText("Rank 22").getAttribute("src")).toContain("rank20");
});

it("shows no broken image below the first badge", () => {
    show(3);
    expect(screen.queryByAltText("Rank 3")).toBeNull();
});
